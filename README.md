# wallwave

Wi-Fi gesture recognition through walls. This repo is our MVP: an interactive 3D demo of how Wi-Fi signals travel around a person and a wall, and two machine-learning experiments on real Wi-Fi data.

**Live demo:** [wallwave.fly.dev](https://wallwave.fly.dev) · **Results report:** [Weights & Biases](https://wandb.ai/richardli0-wat-ai/csi-bench/reports/Wallwave:-training-from-scratch-vs-MAE-pretraining-on-CSI-Bench--VmlldzoxODQxNTIxNw==)

![The wallwave scene: a transmitter and receiver on one side of a wall, a person on the other, with signal waves spreading through the room.](docs/demo-desktop.png)

## The idea

When someone moves, the Wi-Fi signal between a router and a receiver changes. The receiver measures this as channel state information (CSI): one value per frequency band, many times a second. A model can learn to recognize gestures from those patterns, with no camera and nothing to wear.

The hard part is that the room and the hardware shape CSI more than the person does. A model trained in one room often fails in another. We want a model that works in rooms it has never seen and recalibrates from a few examples when it doesn't.

![The planned system: Wi-Fi hardware, signal processing, a foundation model and gesture recognition, with a loop that recalibrates the model from a few examples in a new room.](docs/slide-system.png)

## What the MVP has

- **A 3D demo** in the browser. Place a transmitter, receiver, person and wall; switch between same room, through wall and another room; play gestures and watch the signal paths and waves change.
- **Two experiments on real data**, on [CSI-Bench](https://github.com/Jenny-Zhu/CSI-Bench-Real-WiFi-Sensing-Benchmark)'s 5-activity task (walking, running, jumping, waving, seated breathing). Both use the same model, CSI-Bench's time-step Transformer. One is trained from scratch for 30 epochs. The other spends 10 epochs on MAE-style pretraining (hide half of each clip, learn to fill it back in, no labels), then 20 on fine-tuning.
- **A Results page** in the app with the real numbers, training curves and confusion matrices.
- **Replayable video sequences** for explaining the project (see [Video sequences](#video-sequences)).

![The two experiments: MAE pretraining hides half of each clip and learns to fill it back in; the pretrained model spends 10 of its 30 epochs on this, the other model spends all 30 on labelled data.](docs/slide-experiments.png)

## Results

Accuracy is the share of 5-second clips labelled correctly, on each of CSI-Bench's four test sets. Macro F1 weights all five activities equally.

| Test set | From scratch | Pretrained | Macro F1: scratch → pretrained |
|---|---:|---:|---:|
| Familiar rooms | 85.2% | 84.9% | 0.786 → 0.766 |
| New people | 47.4% | **51.5%** | 0.304 → 0.333 |
| New rooms | **34.1%** | 32.0% | 0.214 → 0.222 |
| New devices | 31.1% | **32.6%** | 0.250 → 0.277 |

![Test accuracy for both models on familiar rooms, new people, new rooms and new devices.](ml/runs/har-transformer-pretrained/comparison.png)

- Both models drop sharply in new conditions. Walking is about half the clips, so always guessing "walking" scores about 51%.
- Pretraining helped a little with new people and new devices and hurt a little in new rooms. With one run each, small gaps may be noise.
- Pretraining used about 21,000 clips. Published Wi-Fi studies pretrain on over a million.

> **Why didn't pretraining help in new rooms?** Our best guess, not yet tested: pretraining only saw the same rooms as the labelled training data, and most of the CSI signal comes from the room itself. So learning to fill in hidden parts mostly teaches the model *those* rooms; nothing in it teaches the model to ignore the room. Ten epochs on a few rooms can't make it room-independent. That's the case for our plan: pretrain on many more rooms, and adapt with a few examples from each new room (domain adaptation). The 2.1-point drop is also within the ~2-point swing we saw between neighbouring epochs, so it may be noise.

Full write-ups: [trained from scratch](ml/trained_from_scratch.md) and [pretrained](ml/pretrained.md). Notebooks: [trained_from_scratch.ipynb](ml/trained_from_scratch.ipynb) and [pretrained.ipynb](ml/pretrained.ipynb). Raw outputs are in [ml/runs/](ml/runs/). Both ran on a free Kaggle T4, about 7 GPU-hours in total.

## Next

1. **Our own data.** A Wi-Fi card that reports CSI, recording on a laptop. Same room first, then the person behind a wall with the radios fixed, then new pairs of rooms. Data collection runs throughout.
2. **Hand gestures.** CSI-Bench has no gesture task, so we move to [Widar3.0](https://tns.thss.tsinghua.edu.cn/widar3.0/), a public hand-gesture dataset, plus our recordings.
3. **One change at a time,** against the same baseline: more pretraining data, a ViT-style patch model (120 tokens per clip instead of 500), and fewer examples to set up a new room.
4. **A real-time system and setup app.**

## Run locally

Needs Node.js 20.19+ or 22.12+ and a browser with WebGL.

```sh
npm ci
npm run dev -- --port 5173    # http://127.0.0.1:5173
npm test                      # unit tests
npx playwright install chromium
npm run test:e2e              # browser tests
npm run build                 # production build in dist/
```

## Using the demo

- Drag to orbit, right-drag to pan, scroll to zoom. **Reset view** appears once you move the camera.
- **Layout:** same room, through wall, or other room (an L-shaped wall with a doorway).
- **Gesture:** clap, sweep, push/pull, circle, raise hand or wave. Play/pause is at the bottom centre.
- **Objects:** pick one to edit its position and rotation, or drag it with **Move in 3D**.
- **New room:** moves everything into a different room and compares the signal paths with the first one.
- **Signal model:** *Simple model* draws straight paths in the browser. *Sionna ray tracing* computes physically based paths with the optional local service below.
- The sun/moon button switches light and dark mode.

## Video sequences

The app can play scripted, replayable sequences for recording a video: open `?demo=<name>` (for example `?demo=experiments`), press Shift+D to replay and Escape to stop, and add `?speed=0.5` to slow one down. Sequences include `paths-converge`, `csi-strip`, `raise-hand`, `room-shift`, `benchmark`, `experiments`, `transformer`, `mae`, `results-compare`, `pipeline`, `wall-trial`, `tokens-vs-patches`, `adapt`, `system` and `eight-months`.

`scripts/record-demo.mjs` records them frame by frame to 1080p MP4s. Start the dev server, then:

```sh
node scripts/record-demo.mjs --demo experiments --theme both --out videos/
node scripts/record-demo.mjs --all --theme both --out videos/
```

See [docs/demo-video.md](docs/demo-video.md) for every option.

## Optional: Sionna RT backend

Physically based signal paths through the wall and floor, using [Sionna RT](https://nvlabs.github.io/sionna/). Runs locally only; the live demo uses the simple model.

```sh
uv venv --python 3.12 backend/.venv
uv pip install --python backend/.venv/bin/python -r backend/requirements.txt
brew install llvm   # macOS CPU runtime, if needed
backend/.venv/bin/python -m uvicorn backend.app:app --host 127.0.0.1 --port 8000
```

Then pick **Sionna ray tracing** under **Signal model**. The person isn't part of the Sionna geometry, so paths show how the radio waves move through the room, not gesture-dependent CSI. Backend tests: `backend/.venv/bin/python -m pytest backend/test_backend.py -q`.

## Deploy

The web app deploys to [Fly.io](https://fly.io) as a static build served by nginx (`Dockerfile`, `nginx.conf`, `fly.toml`). The Sionna backend isn't included.

```sh
fly deploy
```

## Stack

| Part | Tools | Why |
|---|---|---|
| 3D demo | React, TypeScript, Three.js, React Three Fiber, Drei, Vite | An interactive 3D room in any browser, nothing to install |
| Optional signal paths | Python, FastAPI, Sionna RT | Physically based paths through walls |
| Experiments | CSI-Bench's PyTorch pipeline, NumPy, pandas, scikit-learn, Matplotlib | Reuse a tested training pipeline and focus on the experiment |
| Training and tracking | Kaggle (free T4), Weights & Biases | Free GPUs with the dataset already hosted; compare runs |
| Tests | Node test runner with tsx, Playwright, pytest | Unit, browser and backend checks |

## Repo layout

| Path | What's there |
|---|---|
| `src/` | The app: scene, propagation model, room transfer, Results page, UI |
| `src/demo/` | Scripted video sequences and the 2D slides they draw |
| `backend/` | Optional Sionna RT service |
| `ml/` | Notebooks, write-ups and raw outputs for both experiments |
| `public/results/` | Results data shown in the app |
| `scripts/` | Video recorder and results importer |
| `tests/` | Browser tests |
