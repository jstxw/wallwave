import json
from pathlib import Path
from unittest.mock import patch
import subprocess
import numpy as np
import pytest
from fastapi.testclient import TestClient
from backend.app import app, solve_lock
from backend.schema import SolveRequest
from backend.solver import solve, to_rt, from_rt, world

@pytest.fixture
def request_data():
    return json.loads((Path(__file__).parent / 'fixtures/through-wall.json').read_text())

@pytest.fixture
def request_model(request_data):
    return SolveRequest.model_validate(request_data)

def test_coordinate_mapping_and_rotation(request_model):
    assert to_rt([1, 2, 3]).tolist() == [1, -3, 2]
    assert from_rt(to_rt([1, 2, 3])) == [1, 2, 3]
    obj = request_model.scene.objects.wall
    obj.rotation = (0, np.pi/2, 0)
    assert np.allclose(world([0, 0, 2], obj), [2, 1.55, 0])

def test_live_solver_los_and_reflections(request_model):
    result = solve(request_model)
    assert result['backend'] == 'Sionna RT'
    direct = next(p for p in result['paths'] if p['kind'] == 'direct')
    assert np.allclose(direct['points'], [[-3.7, 1.3, 2.4], [-3.4, 1.27, -2.4]])
    assert direct['delayNs'] == pytest.approx(direct['lengthM']/299792458*1e9, rel=1e-5)
    # Isotropic free-space link provides an independent order-of-magnitude check.
    expected = 20*np.log10((299792458/5.8e9)/(4*np.pi*direct['lengthM']))
    assert direct['gainDb'] == pytest.approx(expected, abs=0.1)
    assert any('wall' in p['label'] for p in result['paths'])
    assert any('floor' in p['label'] for p in result['paths'])
    assert all(np.isfinite(p['gainDb']) for p in result['paths'])

def test_zero_depth(request_model):
    request_model.settings.maxDepth = 0
    result = solve(request_model)
    assert len(result['paths']) == 1
    assert result['paths'][0]['kind'] == 'direct'

def test_wall_disabled(request_model):
    request_model.scene.wall.enabled = False
    result = solve(request_model)
    assert result['paths']
    assert all('wall' not in p['label'] for p in result['paths'])

def test_transmission_and_no_path_are_genuine(request_model):
    # For this test, put RX across the wall; the shipped through-wall preset still keeps radios together.
    request_model.scene.objects.tx.position = (-2, 1, 0)
    request_model.scene.objects.rx.position = (2, 1, 0)
    request_model.settings.maxDepth = 1
    paths = solve(request_model)['paths']
    assert paths and all(p['kind'] == 'transmitted' for p in paths)
    assert any('wall transmission' in p['label'] for p in paths)
    request_model.settings.refraction = False
    assert solve(request_model)['paths'] == []

def test_rotated_moved_wall(request_model):
    wall = request_model.scene.objects.wall
    wall.position = (0.3, 1.55, 0)
    wall.rotation = (0, 0.3, 0)
    paths = solve(request_model)['paths']
    bounce = next(p for p in paths if p['label'] == 'wall specular reflection')
    relative = np.asarray(bounce['points'][1]) - wall.position
    normal = np.array([np.cos(0.3), 0, -np.sin(0.3)])
    assert abs(relative @ normal) < 1e-4

def test_api_validation_and_busy(request_data):
    client = TestClient(app)
    bad = {**request_data, 'settings': {'maxDepth': 1000}}
    assert client.post('/propagation', json=bad).status_code == 422
    solve_lock.acquire()
    try:
        assert client.post('/propagation', json=request_data).status_code == 429
    finally:
        solve_lock.release()

def test_api_failure_timeout_and_success(request_data):
    client = TestClient(app)
    with patch('backend.app.subprocess.run', return_value=subprocess.CompletedProcess([], 1, '', 'ImportError: missing runtime')):
        response = client.post('/propagation', json=request_data)
        assert response.status_code == 503 and 'missing runtime' in response.json()['detail']
    with patch('backend.app.subprocess.run', side_effect=subprocess.TimeoutExpired('solver', 90)):
        assert client.post('/propagation', json=request_data).status_code == 504
    with patch('backend.app.subprocess.run', return_value=subprocess.CompletedProcess([], 0, '{"backend":"Sionna RT","paths":[]}', '')):
        assert client.post('/propagation', json=request_data).json()['paths'] == []
    assert not solve_lock.locked()

def test_field_probes_show_real_wall_transmission_without_moving_radios(request_model):
    original_tx = request_model.scene.objects.tx.position
    original_rx = request_model.scene.objects.rx.position
    result = solve(request_model)
    probes = {p['id']: p['position'] for p in result['probes']}
    assert len(probes) == 9
    assert all(p[0] > 0 for p in probes.values())
    transmitted = [p for p in result['paths'] if p['targetId'] in probes and p['kind'] == 'transmitted']
    assert len(transmitted) >= 9
    assert {p['targetId'] for p in transmitted} == set(probes)
    for path in transmitted:
        assert 4 in path['interactions']
        assert np.allclose(path['points'][-1], probes[path['targetId']])
        assert np.allclose(path['points'][0], [-3.7, 1.3, 2.4])
    assert request_model.scene.objects.tx.position == original_tx
    assert request_model.scene.objects.rx.position == original_rx
    request_model.settings.refraction = False
    blocked = solve(request_model)
    assert not any(p['kind'] == 'transmitted' for p in blocked['paths'])
    assert not any(p['targetId'].startswith('probe-') for p in blocked['paths'])
    request_model.settings.fieldProbes = False
    receiver_only = solve(request_model)
    assert receiver_only['probes'] == []
    assert all(p['targetId'] == 'rx' for p in receiver_only['paths'])


def test_wall_quads_single_wall_matches_legacy_and_pieces_follow_their_thin_side():
    from backend.schema import SolveRequest
    from backend.solver import wall_quads, world
    fixture = json.loads((Path(__file__).parent / 'fixtures' / 'through-wall.json').read_text())
    wall = SolveRequest.model_validate(fixture).scene.objects.wall
    [(corners, thickness)] = wall_quads(wall)
    _, height, width = wall.dimensions
    legacy = [world([0, y, z], wall) for y, z in [(-height/2, -width/2), (height/2, -width/2), (height/2, width/2), (-height/2, width/2)]]
    assert np.allclose(corners, legacy) and thickness == wall.dimensions[0]
    fixture['scene']['objects']['wall']['segments'] = [
        {'position': [0, 0, 0.75], 'dimensions': [0.35, 2.6, 4.7]},
        {'position': [1.0125, 0, -2.925], 'dimensions': [2.375, 2.6, 0.35]},
    ]
    wall = SolveRequest.model_validate(fixture).scene.objects.wall
    quads = wall_quads(wall)
    assert len(quads) == 2 and [t for _, t in quads] == [0.35, 0.35]
    # The return wall's thin side is along the wall frame's z, so its quad spans x and y.
    xs = [np.linalg.inv(np.array(wall_rotation(wall))) @ (np.asarray(c) - np.asarray(wall.position)) for c in quads[1][0]]
    assert np.allclose([p[2] for p in xs], -2.925)


def wall_rotation(wall):
    from backend.solver import rotation
    return rotation(wall)
