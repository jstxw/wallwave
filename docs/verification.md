# Verification

## Kaggle results presentation update

- Imported collaborator-provided CSI-Bench artifacts; no training or checkpoint execution was performed locally. `python3 scripts/import_benchmark.py` validates report accuracy, weighted F1 and support against the result JSON, then publishes metrics and original PNGs.
- `npm run build`: passed; existing Three.js bundle-size advisory remains.
- `npm test`: 11 passed.
- `npm run test:e2e`: 4 passed, 1 skipped (optional live Sionna test). Updated browser coverage verifies saved-run status, standard-test accuracy, cross-environment macro-F1, and confusion-matrix selection.
- Inspected the new Results page at 1440 px desktop width and checked 390 px mobile width: no document-level horizontal overflow. Original saved curves and confusion matrices render.
- Updated interview brief and recording script to explain architecture, priorities, generalization failure, collaborator provenance and checkpoint/report uncertainty.

Historical verification notes below describe earlier stages; the old benchmark deferral has been superseded by the imported run.

## Optional Sionna RT integration

Verified locally with Sionna RT 2.2.1, Mitsuba 3.9.1, Dr.Jit 1.5.0, Python 3.12 and Homebrew LLVM on Apple Silicon.

- Genuine CPU solve through the API returns direct, wall-reflected, floor-reflected and multiple-bounce paths. Reproducible request/response: `backend/fixtures/through-wall.json` and `backend/fixtures/through-wall-result.json`. These are **simulation outputs**, not radio measurements or ML metrics.
- `backend/.venv/bin/python -m pytest backend/test_backend.py -q`: **9 passing tests**, including actual Sionna solves. Covers coordinate conversion, free-space path gain sanity check, geometric delay, wall/floor reflection labels, depth zero, disabled wall, transmission on/off with an empty blocked result, moved/rotated wall, request bounds, busy service, unavailable runtime and timeout errors. Field-probe checks assert all nine receivers have transmitted solver paths, both radio positions are unchanged, and disabling transmission removes those probe paths. One test-client dependency deprecation warning is non-fatal.
- `npm test`: **11 passing tests**, including room-transfer invariants and RT request invalidation and response validation.
- `RF_FM_TEST_RT=1 npm run test:e2e`: **5 passing browser tests**, including the real running Python service. Covers backend selection, solver results, radio movement, stale-path clearing, depth settings, scene/path exports, service unavailable, empty paths, busy retry, and animation/visibility changes not triggering static RT solves. Also verifies transmitted paths to diagnostic receivers, probe visibility, wave density, source-room capture/transfer/restore/export with an explicit not-run model status, and retains original demo and gizmo coverage.
- `npm run build`: passed. The existing Three.js chunk-size advisory remains.
- The API runs locally on 127.0.0.1:8000; the independent browser demo remains on 127.0.0.1:5173. No deployment or ML work was performed.

The physical model excludes the person and device bodies. It has not been validated against real rooms, hardware, or human scattering. CPU tracing is verified; CUDA/Metal are not. Original MVP notes below describe the earlier illustrative-only delivery.

## Initial MVP verification

Verified locally on 2026-12-05.

- `npm run build`: passed TypeScript checking and Vite production build. Vite reports its expected >500 kB chunk warning for the Three.js bundle (~1.2 MB uncompressed / 344 kB gzip); no build errors.
- `npm test`: 7 passing tests. Covers intended through-wall/same-room/changed-room geometry, finite wall extent/height/rotation, moving endpoints, hide-vs-disable semantics, all four gestures, and geometric delay.
- `npm run test:e2e`: 2 passing Chromium tests. The main test exercises play/pause/restart, each gesture with changing reflected-path length, all presets, object position/yaw edits, wall visibility, gizmo toggle, camera orbit/pan/zoom/reset input, JSON download/content, methodology, Results, reset, and a 390 px mobile layout without horizontal overflow. The second test actually drags the translation gizmo and asserts the shared position and reflected-path length change.
- No uncaught browser page errors in the main interaction test.
- Visually inspected desktop (1440 × 1000) and narrow layout screenshots. Procedural models, grid, wall, paths, labels and controls render. An initial missing transmitter label was fixed by giving Drei HTML labels a stable portal target. Wall label placement was adjusted to avoid the default receiver overlap. Narrow-screen camera framing was adjusted to keep the setup in view.
- Shared T3 preview opens the running app. Its screenshot automation reported “The browser is not producing screenshot frames”; visual checks therefore used a separate local Playwright Chromium browser. The interactive shared preview remains open for the user.

Artifacts: `docs/demo-desktop.png`, `docs/demo-mobile.png`. Re-running browser tests refreshes these captures. The desktop screenshot is intentionally paused at the reset pose; default launch animates.

## Limits of verification

Automated tests are local Chromium checks, not cross-browser/GPU/device certification. Camera gestures are exercised as browser inputs; no calibrated camera trajectory is asserted. There is no validation against real radio measurements, physical propagation software, or recognition data. Sionna RT and ML training were not run. At that stage, the benchmark status file recorded the user-requested deferral; the current Results tab supersedes it with imported Kaggle artifacts.
