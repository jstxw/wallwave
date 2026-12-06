"""Sionna RT 2.2.1 wall/floor model. No mannequin or gesture scattering model."""
import json
import os
from pathlib import Path
import sys
import tempfile
import time
from importlib.metadata import version

# Respect explicit user runtime configuration; discover standard Homebrew LLVM.
if 'DRJIT_LIBLLVM_PATH' not in os.environ:
    for candidate in ['/opt/homebrew/opt/llvm/lib/libLLVM.dylib', '/usr/local/opt/llvm/lib/libLLVM.dylib']:
        if Path(candidate).exists():
            os.environ['DRJIT_LIBLLVM_PATH'] = candidate
            break

import numpy as np
from scipy.spatial.transform import Rotation
from .schema import SolveRequest

# Proper rotation from browser Y-up to RT Z-up: [x,y,z] -> [x,-z,y].
BASIS = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]])

def rotation(obj):
    # Three Euler uses intrinsic XYZ.
    return Rotation.from_euler('XYZ', obj.rotation).as_matrix()

def world(point, obj):
    return rotation(obj) @ np.asarray(point) + np.asarray(obj.position)

def to_rt(point):
    return BASIS @ np.asarray(point)

def from_rt(point):
    return (BASIS.T @ np.asarray(point)).tolist()

def orientation(obj):
    return Rotation.from_matrix(BASIS @ rotation(obj) @ BASIS.T).as_euler('ZYX').tolist()

def wall_quads(wall):
    """Centre-plane quads and material thickness for each solid box of the wall, in browser world coordinates.

    One box of `dimensions` normally; each piece of `segments` for a multi-piece wall (L-shape, doorway). Each box is
    modelled as its centre plane with the box's thinnest side as the material thickness (Sionna's thin-slab model).
    """
    if wall.segments:
        boxes = [(np.asarray(seg.position, dtype=float), np.asarray(seg.dimensions, dtype=float)) for seg in wall.segments]
    else:
        boxes = [(np.zeros(3), np.asarray(wall.dimensions, dtype=float))]
    quads = []
    for centre, dims in boxes:
        thin = int(np.argmin(dims))
        a, b = [axis for axis in range(3) if axis != thin]
        corners = []
        for sa, sb in [(-1, -1), (1, -1), (1, 1), (-1, 1)]:
            point = centre.copy()
            point[a] += sa * dims[a] / 2
            point[b] += sb * dims[b] / 2
            corners.append(world(point, wall))
        quads.append((corners, float(dims[thin])))
    return quads

def write_quad(path, vertices):
    # Single surface: material thickness handles transmission; avoid counting a solid wall twice.
    lines = ['v ' + ' '.join(str(float(x)) for x in to_rt(v)) for v in vertices]
    path.write_text('\n'.join(lines + ['f 1 2 3', 'f 1 3 4']) + '\n')

def solve(request: SolveRequest):
    start = time.perf_counter()
    import mitsuba as mi
    mi.set_variant(os.environ.get('RF_FM_MI_VARIANT', 'llvm_ad_mono_polarized'))
    from sionna.rt import load_scene, SceneObject, ITURadioMaterial, PlanarArray, Transmitter, Receiver, PathSolver

    config, settings = request.scene, request.settings
    scene = load_scene()
    scene.frequency = config.frequencyGHz * 1e9
    scene.tx_array = PlanarArray(num_rows=1, num_cols=1, pattern='iso', polarization='V')
    scene.rx_array = PlanarArray(num_rows=1, num_cols=1, pattern='iso', polarization='V')
    tx = to_rt(world([0, 0.25, 0], config.objects.tx))
    rx = to_rt(world([0, 0.22, 0], config.objects.rx))
    if np.linalg.norm(tx - rx) < 0.01:
        raise ValueError('TX and RX antenna centers must be at least 1 cm apart.')
    scene.add(Transmitter('tx', position=tx.tolist(), orientation=orientation(config.objects.tx)))
    scene.add(Receiver('rx', position=rx.tolist(), orientation=orientation(config.objects.rx)))
    # Diagnostic receivers sample the opposite side of the wall; these are not extra hardware.
    targets = [('rx', rx)]
    probes = []
    if settings.fieldProbes:
        wall = config.objects.wall
        local_tx = rotation(wall).T @ (world([0, 0.25, 0], config.objects.tx) - np.asarray(wall.position))
        side = 1 if local_tx[0] <= 0 else -1
        for height_fraction in [-0.25, 0, 0.25]:
            for width_fraction in [-0.3, 0, 0.3]:
                point = world([side * (2.5 + wall.dimensions[0]/2), height_fraction * wall.dimensions[1], width_fraction * wall.dimensions[2]], wall)
                point[1] = max(0.25, point[1])
                name = f'probe-{len(probes) + 1}'
                position = to_rt(point)
                scene.add(Receiver(name, position=position.tolist()))
                targets.append((name, position))
                probes.append({'id': name, 'position': point.tolist()})
    with tempfile.TemporaryDirectory(prefix='rf-fm-rt-') as temp:
        root = Path(temp)
        floor_file = root / 'floor.obj'
        write_quad(floor_file, [[-50, 0, -50], [-50, 0, 50], [50, 0, 50], [50, 0, -50]])
        floor_material = ITURadioMaterial('floor-concrete', 'concrete', thickness=0.2)
        objects = [SceneObject(fname=str(floor_file), name='floor', radio_material=floor_material)]
        if config.wall.enabled:
            wall = config.objects.wall
            for index, (vertices, thickness) in enumerate(wall_quads(wall)):
                wall_file = root / f'wall-{index}.obj'
                write_quad(wall_file, vertices)
                material = ITURadioMaterial(f'partition-{index}', settings.wallMaterial, thickness=thickness)
                objects.append(SceneObject(fname=str(wall_file), name=f'wall-{index}', radio_material=material))
        scene.edit(add=objects)
        paths = PathSolver(deterministic=True)(
            scene, max_depth=settings.maxDepth, samples_per_src=settings.samplesPerSource,
            max_num_paths_per_src=100000, synthetic_array=True, los=True,
            specular_reflection=True, diffuse_reflection=False, refraction=settings.refraction,
            diffraction=False, seed=settings.seed,
        )
        valid_shape = paths.valid.shape
        valid = paths.valid.numpy().reshape(-1)
        count = len(valid)
        stored_depth = paths.vertices.shape[0] # Sionna keeps a padding slot even for depth=0.
        vertices = paths.vertices.numpy().reshape(stored_depth, count, 3)
        interactions = paths.interactions.numpy().reshape(stored_depth, count)
        shape_ids = paths.objects.numpy().reshape(stored_depth, count)
        shape_names = {int(obj.object_id): name for name, obj in scene.objects.items()}
        delays = paths.tau.numpy().reshape(-1)
        real, imag = (part.numpy().reshape(-1) for part in paths.a)
        output = []
        interaction_names = {1: 'specular reflection', 2: 'diffuse reflection', 4: 'transmission', 8: 'diffraction'}
        for i in np.flatnonzero(valid):
            receiver_index = np.unravel_index(i, valid_shape)[0]
            target_id, target_position = targets[receiver_index]
            codes = [int(v) for v in interactions[:, i] if v != 0]
            points = [from_rt(tx)] + [from_rt(vertices[d, i]) for d in range(stored_depth) if interactions[d, i] != 0] + [from_rt(target_position)]
            power = float(real[i] ** 2 + imag[i] ** 2)
            if not power > 0 or not np.isfinite(power):
                continue
            kind = 'direct' if not codes else 'transmitted' if 4 in codes else 'reflected'
            output.append({
                'id': f'rt-{i}', 'targetId': target_id, 'kind': kind, 'label': 'Line of sight' if not codes else ' → '.join(f'{shape_names.get(int(shape_ids[d, i]), "surface")} {interaction_names.get(int(interactions[d, i]), "interaction")}' for d in range(stored_depth) if interactions[d, i] != 0),
                'points': points, 'lengthM': float(np.linalg.norm(np.diff(points, axis=0), axis=1).sum()),
                'delayNs': float(delays[i] * 1e9), 'gainDb': float(10 * np.log10(power)),
                'coefficient': [float(real[i]), float(imag[i])], 'interactions': codes,
            })
        output.sort(key=lambda p: p['gainDb'], reverse=True)
        total = len(output)
        # Preserve the actual receiver link first, then distribute a display budget among probes.
        primary = [p for p in output if p['targetId'] == 'rx']
        field = [p for p in output if p['targetId'] != 'rx']
        displayed = primary[:16] + field[:64 - min(16, len(primary))]
        return {
            'backend': 'Sionna RT', 'paths': displayed, 'totalPaths': total, 'probes': probes,
            'metadata': {'version': version('sionna-rt'), 'variant': mi.variant(), 'elapsedMs': round((time.perf_counter() - start) * 1000),
                'frequencyGHz': config.frequencyGHz, 'settings': settings.model_dump(), 'antenna': '1×1 isotropic, vertical polarization',
                'geometry': 'Finite wall center plane + 100 m concrete floor. Human and device bodies excluded.',
                'wallThicknessM': config.objects.wall.dimensions[0], 'maxDisplayedPaths': 64, 'fieldProbes': len(probes)},
        }

if __name__ == '__main__':
    request = SolveRequest.model_validate_json(sys.stdin.read())
    # Keep stdout exclusively JSON, even if an underlying library prints diagnostics.
    from contextlib import redirect_stdout
    with redirect_stdout(sys.stderr):
        result = solve(request)
    print(json.dumps(result, allow_nan=False))
