# Recording a video of the app

wallwave can play short scripted scenes for a video. Scenes that show recognition, accuracy or adaptation are concept
animations (the app does not recognise gestures from the Wi-Fi signal) and carry a small "Concept animation" tag. The
signal strip is computed from the scene and says "Simulated from the scene". `?tag=off` hides both.

In video order: `paths-converge`, `csi-strip`, `raise-hand`, `room-shift`, `mae`, `pipeline` (a slide: the five data layers),
`wall-trial` (a slide: same room, next door, check it repeats, a new pair of rooms),
`tokens-vs-patches`, `results`,
`benchmark` (a slide: CSI-Bench's test sets, the 5 activities, the tools and why, and the move to Widar3.0),
`experiments` (a slide: what MAE pretraining is, and the two runs' 30-epoch budgets), `results-compare` (the real
numbers from `public/results/benchmark.json`), `transformer`, `wave`, `adapt`, `tour`, `roadmap`, `system`,
`eight-months` (a slide: the 8-month plan, with data collection throughout, and the team).

## Play one

- Open the app with `?demo=<name>`, e.g. `http://127.0.0.1:5173/?demo=raise-hand`. It plays once the page is ready.
- Shift+D plays it again from the start. Escape stops it and puts your view and layout back.
- From the browser console: `__wallwaveDemo.play('room-shift')`, `.stop()`, `.seek(4.5)`, `.step(1 / 60)`, `.duration()`.

## Record MP4s

Start the dev server (`npx vite --host 127.0.0.1 --port 5173 --strictPort`), then run
`node scripts/record-demo.mjs --all --theme both --out videos/`. A hidden Chromium draws every frame at its exact time,
so the videos are smooth however slow the machine is. ffmpeg turns the frames into H.264 MP4s (1920×1080, 60 fps) and the
frames are deleted. Use `--demo raise-hand` for one scene, and `--stills 1,4.5,7` for PNG stills instead of video.
Other flags: `--port`, `--fps`, `--width`, `--height`, `--tag off`. You need ffmpeg (`brew install ffmpeg`).

## Make a new one

Each scene is a short list of beats in `src/demo/sequences.ts`, built from the kit in `src/demo/kit.ts`: camera
`shot`/`push`, `preset`/`move` (objects glide), `gesture`, `disturb`, `pathPulse`, `receiverPulse`, `callout`, `strip`,
`caption`, and 2D `stage` elements (`src/demo/stage.tsx`). Add it to `sequences` in `src/demo/index.ts`.
