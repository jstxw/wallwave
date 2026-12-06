# RF-FM · Spatial research lab

A local, interactive 3D MVP for discussing Wi-Fi CSI experiments across rooms and through walls. **Default propagation is illustrative. Optional Sionna RT computes paths for a simplified wall/floor environment. Neither mode is measured CSI or an activity classifier.**

![RF-FM lab in the through-wall preset: transmitter and receiver in Area A, the participant in Area B behind the partition wall, with direct and person-reflected paths and their geometric length and delay.](docs/demo-desktop.png)

*Through-wall preset, illustrative propagation: both radios share Area A and the participant stands behind the partition wall in Area B.*

## Interview MVP and current evidence

Read [the interview brief](docs/interview-brief.md) for the high-level assessment, stack decisions, must-have scope and ordered next steps.

The Results tab now displays the collaborator-provided **CSI-Bench supervised transformer** Kaggle run in [`ml/runs/har-transformer-scratch`](ml/runs/har-transformer-scratch/): **85.2% standard-test accuracy, 34.1% cross-environment, 31.1% cross-device and 47.4% cross-user**. The environment gap is 51.1 percentage points. Transfer scores fall below an always-walking baseline. This is an offline activity-recognition experiment, independent of the scene and simulator; it does not validate live through-wall sensing or foundation-model pretraining.

![Accuracy by test split for the from-scratch transformer: 85.2% on seen conditions, 47.4% for new users, 34.1% for new rooms and 31.1% for new devices, against an always-guess-walking baseline of about 51%.](ml/figures/trained_from_scratch_accuracy_by_split.png)

The full write-up is in [ml/trained_from_scratch.md](ml/trained_from_scratch.md). Training curves and confusion matrices are under [ML benchmark scope](#ml-benchmark-scope).

The UI includes saved training curves, selectable confusion matrices, accuracy, macro-F1, weighted F1, sample counts, and provenance. `python3 scripts/import_benchmark.py` regenerates its JSON and PNG assets from the saved exports without loading the checkpoint or training a model. It checks report/JSON agreement. The saved validation report appears to use epoch 30 while the summary selects epoch 28; checkpoint alignment and raw-data split hygiene still need auditing.

## Run locally

Requires Node.js 20.19+ or 22.12+ and a WebGL-capable browser.

```sh
npm ci
npm run dev -- --port 5173
```

Open http://127.0.0.1:5173. The default demo needs no credentials, database, Python environment, or downloaded 3D assets. Python is required only for the optional Sionna backend below. The optional web fonts fall back to system fonts when offline.

```sh
npm run build          # TypeScript + production bundle in dist/
npm run preview        # serve production bundle locally
npm test               # geometry and gesture checks
npx playwright install chromium
npm run test:e2e        # browser interaction checks; starts Vite if needed
```

## Optional Sionna RT backend

Tested locally with Python 3.12, Sionna RT 2.2.1, and LLVM CPU tracing on Apple Silicon.

```sh
# From the repository root; requires uv (or use standard Python venv + pip).
uv venv --python 3.12 backend/.venv
uv pip install --python backend/.venv/bin/python -r backend/requirements.txt
# macOS CPU runtime, if LLVM is not already installed:
brew install llvm
backend/.venv/bin/python -m uvicorn backend.app:app --host 127.0.0.1 --port 8000
```

Keep this terminal running beside Vite. In **Propagation backend**, select **Sionna RT · optional local service**. Open **Radio & solver settings** to adjust frequency, wall material, max interactions, sample count, and transmission. Initial defaults: 5.8 GHz, ITU plasterboard, depth 3, 10,000 samples/source, seed 42, transmission enabled. Both antennas are 1×1 isotropic with vertical polarization.

The solver discovers standard Homebrew LLVM paths. On other systems set `DRJIT_LIBLLVM_PATH` to the installed LLVM shared library. CPU tracing uses `llvm_ad_mono_polarized`; `RF_FM_MI_VARIANT` can select another installed Mitsuba variant (CUDA/Metal are not verified here). See [Sionna installation](https://nvlabs.github.io/sionna/installation.html) for runtime prerequisites. Missing packages/runtime errors appear in the panel; the independent illustrative mode remains available.

`VITE_RT_API_URL` overrides `http://127.0.0.1:8000` when starting Vite. The API permits browser origins on localhost/127.0.0.1 ports 5173 and 4173. Keep the API bound to loopback: it is a local prototype, without authentication. `/health` reports dependency presence, not successful runtime initialization. `POST /propagation` takes `{scene, settings}`; see `backend/fixtures/through-wall.json`.

Radio/wall/configuration changes clear the old rays immediately, debounce 400 ms, and trigger a new solve. Person/gesture/time/visibility changes do not trigger solves because the person is outside this physical model. Superseded responses are discarded. One isolated subprocess runs at a time with a 90-second timeout and bounded solver settings; busy requests retry without accumulating a queue. No fallback rays are drawn on error or when the solver finds no paths. Use **Recompute / retry**, or explicitly select illustrative mode.

**Export RT paths** saves the current solver response and exact request to a local JSON file. **Export scene** also records the selected backend and settings. `backend/fixtures/through-wall-result.json` is a genuine local solver response, not measured data or an ML result.

```sh
# Reproduce a physical solve without the browser:
backend/.venv/bin/python -m backend.solver < backend/fixtures/through-wall.json > /tmp/rf-fm-paths.json
# Backend and optional live-browser tests:
uv pip install --python backend/.venv/bin/python -r backend/requirements-test.txt
backend/.venv/bin/python -m pytest backend/test_backend.py -q
RF_FM_TEST_RT=1 npm run test:e2e  # API must be running; normal test:e2e skips the live RT test
```

### Sionna model scope

- Browser Y-up coordinates map to RT Z-up with `[x,y,z] → [x,-z,y]`; rotations and returned vertices are transformed consistently. Device antenna centers match illustrative endpoints.
- The finite wall becomes its center surface. Its width, height, position and rotation come from shared configuration; its thickness comes from `dimensions[0]` and is applied to the ITU radio material. This follows [Sionna's thin-slab transmission model](https://nvlabs.github.io/sionna/rt/api/paths_solvers.html), avoiding double-counting a solid box's two surfaces.
- A 100 m square concrete floor lies at grid height Y=0, with 0.2 m material thickness. The rendering floor is offset slightly below the grid solely to avoid z-fighting. Floor extents/material are fixed in this MVP.
- Solve includes line of sight, specular reflections and optional transmission, up to the configured interaction depth. Diffraction and diffuse scattering are off. Sampling is finite; this is not a guarantee of discovering every physical path.
- Path vertices, unnormalized delays, and complex coefficients come from Sionna. Gain is `10 log10(|a|²)` per path, not received dBm or aggregate channel gain. Euclidean length is calculated from returned vertices. Up to 64 valid, nonzero finite-gain paths are displayed: up to 16 strongest paths to the blue radio, followed by the strongest virtual-probe paths; total count is reported; complex coefficients and interaction codes are included in exports. See [Sionna Paths](https://nvlabs.github.io/sionna/rt/api/paths.html).
- The mannequin, gestures, router/NIC bodies and decorative stands are **excluded** from the RT geometry. Changing the person does not affect Sionna paths. There is no physically modeled human scattering, gesture-dependent CSI, hardware calibration, or recognition. Animated pulses remain decorative; dashed RT paths contain transmission interactions. The default through-wall preset still places both radios on one side, so RT may show clear radio-to-radio paths and reflections, not person returns.
- ITU material parameters are standard model inputs, not measurements of the actual room. `wall.material` and `illustrativeLossDb` remain illustrative metadata; Sionna uses the separately exported `settings.wallMaterial` and does not apply the placeholder 6 dB loss.

## Through-wall waves and room transfer

![Sionna RT mode with Show waves beyond wall enabled: 22 paths, made up of 4 radio-link paths and 18 paths transmitted through the wall to nine virtual probes.](docs/sionna-desktop.png)

*Sionna RT on the default through-wall scene: cyan direct and violet reflected radio-link paths, and amber paths transmitted to the nine virtual probes beyond the wall.*

**Show waves beyond wall** is enabled by default in Sionna mode. Nine amber virtual receivers form a 3×3 sampling plane 2.5 m beyond the wall surface, on the side opposite TX. Sionna calculates paths to those receivers as well as the blue radio. They reveal actual simulated wall transmission without moving the two scene radios to opposite sides. The default scene returns 4 radio-link paths and 18 transmitted probe paths with the pinned solver/settings. Probe endpoints, target IDs, and Sionna interaction codes are included in exports. Turning off **Transmission** removes transmitted paths; turning off **Show waves beyond wall** returns to the original radio-to-radio view. Virtual probes are not hardware and their paths are not human reflections.

Transmitted paths are amber, direct paths cyan, and reflected paths violet. **Wave density** changes the number of animated pulse rings per path (4–20, default 12). Instanced geometry keeps this visualization efficient. Density, ring shape, and pulse speed are decorative, not measured wavefronts or signal strength.

**Room transfer → Move to new space** saves an immutable source-room snapshot (configuration, paths, backend settings) and moves all four scene objects into a translated, rotated, stretched layout with a wider/taller/thicker wall. IDs, roles, frequency, antenna/material settings, and gesture pose stay fixed. Playback pauses so the initial comparison uses the same pose. Sionna recomputes the new room; the comparison reports displayed radio-link path count, earliest delay, and strongest per-path gain, excluding virtual probes. **Restore source** returns to the snapshot. **Export comparison** saves both setups/results and an explicit `generalization.status: "not_run"`.

![Room transfer after Move to new space: a wider, rotated wall with every object moved, and a panel comparing source and new-room radio links with model evaluation marked as not run.](docs/room-transfer.png)

*After **Move to new space** (illustrative mode): the panel compares path count and earliest delay between the source and new room. The older model is not loaded.*

Reproducible Sionna request/results for the transferred default layout are in `backend/fixtures/new-space.json` and `backend/fixtures/new-space-result.json`.

The source snapshot is a propagation reference, **not a trained model**. The UI illustrates the intended experiment: keep an older model's weights fixed, then evaluate it on labeled data from a new room. No model is loaded into the scene and no scene-specific predictions or accuracy are manufactured. The separate Results tab shows the imported offline benchmark. Changed propagation alone cannot establish successful classifier generalization.

## Using the demo

- Orbit with left-drag, pan with right-drag, zoom with the wheel. Use the focus icon to reset the camera.
- Choose **Same room**, **Through wall**, or **Changed room**. Through wall places both radios in Area A and the participant in Area B. Changed room rotates/resizes the wall and changes all three object positions. Area labels denote the default layout, not dynamic room segmentation.
- Choose clap, sweep, push/pull, or circle. Pause freezes both the gesture and decorative signal pulses; restart returns animation time to zero.
- Select an object by its model, label, or panel button. Edit X/Y/Z in meters and yaw in degrees. Toggle **Move in 3D** to use Drei's translation gizmo. Orbit is disabled while dragging the gizmo. Hidden walls can still be selected/edited in the panel.
- Wall visibility is visual only; intersections remain active. In illustrative mode, dashed paths intersect the wall; in RT mode, dashes indicate transmission interactions.
- **Export scene** downloads the current configuration as JSON, including the animation time and backend settings. **Reset scene** restores the initial through-wall scene, clap gesture, playback, camera, illustrative backend and default radio settings. Preset selection resets positions and time while preserving gesture/playback.
- Results is a separate tab. It reads `public/results/benchmark.json` generated from the saved CSI-Bench run, and displays imported metrics and original plots with evidence limits.

<details>
<summary>Narrow-viewport layout</summary>

<img src="docs/demo-mobile.png" alt="The lab on a 390 px wide viewport: the scene sits above the path summary, followed by the stacked experiment controls." width="320">

</details>

## Architecture and decisions

| File | Responsibility |
| --- | --- |
| `src/model.ts` | Shared typed `SceneConfig`, stable IDs, roles, transforms, dimensions, presets, wall properties, gesture and animation time. Pure procedural pose calculation. |
| `src/propagation.ts` | `PropagationBackend.calculate(config)` returns path coordinates, geometric length/delay, intersecting segment count, and explicitly illustrative wall loss. Independent of React/rendering. |
| `src/sionna.ts`, `src/usePropagation.ts` | RT request/response contract; backend selection, debounced asynchronous solving, stale-result protection, timeout/error handling. |
| `backend/app.py`, `backend/schema.py`, `backend/solver.py` | Optional validated FastAPI endpoint, bounded isolated solver process, coordinate/material/antenna translation and Sionna path serialization. |
| `src/Scene.tsx` | React Three Fiber/Three rendering; procedural mannequin/devices; Drei labels, orbit and transform controls; animated path pulses. |
| `src/roomTransfer.ts`, `src/RoomTransferPanel.tsx` | Source-room reference, transformed new-space configuration, radio-link comparison and explicit not-run model status. |
| `src/App.tsx` | Shared configuration state, controls, selection, JSON export, results and model-card UI. |
| `public/results/benchmark.json` | Imported Kaggle metrics, provenance and evidence limits; generated by `scripts/import_benchmark.py`. |
| `src/propagation.test.ts` | Preset geometry, finite rotated-wall intersection, endpoints, wall visibility, all gesture poses, delay. |
| `tests/demo.spec.ts` | Real browser playback, gestures, presets, edits, camera interaction, export, Results, reset and narrow viewport. |

A single configuration drives geometry and propagation. Animation advances at up to 30 updates per second; the browser renders independently. Simple deterministic joint poses favor an understandable demonstration over anatomical accuracy. Device dimensions and wall dimensions drive rendered geometry; human dimensions describe the approximate fixed procedural mannequin envelope. Objects can be moved into implausible arrangements deliberately; there is no collision or layout validity solver. The viewport catches renderer failures and explains WebGL requirements.

Vite serves the browser independently. An optional FastAPI service runs Sionna RT; scene rendering receives the selected backend’s common path representation. A production build includes Three.js and has a relatively large bundle (~1.2 MB uncompressed); this MVP prioritizes a self-contained scene over code-splitting. Exported configuration is a local snapshot; import, persistence across reloads, and schema migration are deferred.

## Illustrative propagation assumptions

1. Direct TX → RX and one TX → right hand → RX path. The hand is an animated illustrative scatter point, **not** a specular reflection solution. Endpoints follow positions, yaw, and gesture time.
2. Each segment is tested against the finite oriented wall box with a local-space slab intersection. A segment touching or beginning inside the wall counts as intersecting. A two-leg reflected path may count two crossings. Visibility does not affect this calculation; `wall.enabled` does.
3. Length is the sum of Euclidean segment lengths. Delay is length / 299,792,458 m/s. Neither is a measured channel value.
4. A placeholder wall loss of 6 dB per intersecting segment is returned by the interface, not estimated from radio material or calibrated data. It is not total path loss and does not control rendering brightness.
5. Pulse speed is slowed for visualization, colors identify path types, and dashes indicate wall intersections. Rays do not carry amplitude, phase, Doppler, complex channel coefficients, or CSI.
6. `frequencyGHz: 5.8` and the generic material label are configuration metadata, unused by the illustrative model. No antenna arrays/patterns, free-space loss, diffraction, or full multipath are solved.

## Implemented vs. deferred

| Feature | MVP status |
| --- | --- |
| Dark responsive lab interface, dominant 3D scene | Implemented |
| Red router with antennas, blue receiver, articulated green figure | Implemented procedurally; no model downloads |
| Ground grid, lighting, shadows, labels, camera controls | Implemented |
| Clap, sweep, push/pull, circle; play/pause/restart | Implemented stylized joint motion |
| Direct and person-reflected paths with moving pulses | Implemented, explicitly illustrative |
| Dynamic path endpoints; finite rotated-wall intersections | Implemented and tested |
| Three layout presets; through-wall radios on same side | Implemented and tested |
| Selection, position/yaw fields, translation gizmo, wall visibility | Implemented |
| Reset and local JSON export | Implemented |
| Results tab with saved Kaggle reports and plots | Implemented |
| Through-wall diagnostic field probes and wave density | Implemented; virtual receivers are labeled and separated from radio-link results |
| Room transfer with source snapshot, restore and export | Implemented; propagation comparison only, model generalization not evaluated |
| Optional Sionna RT backend | Implemented and locally tested: wall/floor geometry, antennas, ITU materials, solver paths, settings, exports |
| Physically calibrated room/material model | Deferred; ITU defaults are not measured room properties |
| Physically useful human scattering / time-varying CSI | Deferred; needs body/material/channel modeling and validation |
| Real-data ML benchmark | Collaborator-provided CSI-Bench supervised transformer run imported; training not rerun locally |
| Realistic GLB assets, real hardware capture, model inference | Deferred |
| Deployment, authentication, database | Out of scope; local-only MVP |

## ML benchmark scope

The earlier UT-HAR proposal was not executed. The delivered experiment instead uses the CSI-Bench run supplied in `ml/`. It is supervised five-class activity recognition, with one seed and a 30-epoch budget. The transformer is an initial baseline, not a foundation model or a proven architecture winner. See [the interview brief](docs/interview-brief.md) for evaluation, reproducibility gaps and the next experiments.

![Training and validation loss and accuracy over 30 epochs.](ml/runs/har-transformer-scratch/training_results.png)

| Seen conditions (test) | New rooms (cross-environment) |
| --- | --- |
| ![Confusion matrix on the standard test split; most predictions fall on the diagonal.](ml/runs/har-transformer-scratch/confusion_matrix_test.png) | ![Confusion matrix on the cross-environment split; predictions spread across running and walking.](ml/runs/har-transformer-scratch/confusion_matrix_test_cross_env.png) |
| **New devices (cross-device)** | **New users (cross-user)** |
| ![Confusion matrix on the cross-device split.](ml/runs/har-transformer-scratch/confusion_matrix_test_cross_device.png) | ![Confusion matrix on the cross-user split.](ml/runs/har-transformer-scratch/confusion_matrix_test_cross_user.png) |

Room transfer in the scene still does not run classifier inference; its not-run status applies to that specific interactive layout. The imported offline cross-environment result belongs to the benchmark dataset, not the simulated rooms.

See `docs/demo-script.md` for a recording script and `docs/verification.md` for verification notes.
