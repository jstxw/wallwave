// Scripted, replayable sequences for recording a video of the app (see docs/demo-video.md).
//   ?demo=<name>       plays one once the page is ready (App)
//   Shift+D            replays the current one (or raise-hand); Escape stops it
//   ?capture=1         time moves only when stepped (scripts/record-demo.mjs)
//   ?tag=off           hides the tags ("Concept animation", "Simulated from the scene")
// window.__wallwaveDemo = { play(name), stop(), duration(name), seek(t), step(dt), time(), state } for scripts.
import { flushSync } from 'react-dom'
import { adapt, csiStrip, mae, pathsConverge, raiseHand, results, roadmap, roomShift, tokensVsPatches, tour, transformer, wave } from './sequences'
import { demoState } from './store'
import { createDirector, type SequenceBuilder } from './timeline'

/** Names of the sequences that can be played (e.g. via ?demo=<name>; Shift+D plays the first). In video order. */
export const sequences = {
  'paths-converge': pathsConverge, 'csi-strip': csiStrip, 'raise-hand': raiseHand, 'room-shift': roomShift,
  mae, 'tokens-vs-patches': tokensVsPatches, results, transformer, wave, adapt, tour, roadmap,
} satisfies Record<string, SequenceBuilder>
export type DemoName = keyof typeof sequences
export const demoNames = Object.keys(sequences) as DemoName[]

const params = typeof window === 'undefined' ? new URLSearchParams() : new URLSearchParams(window.location.search)
/** Capture mode: the recorder steps time itself, frame by frame. */
export const captureMode = params.get('capture') === '1'

const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') stopDemo() }

/** Tags on ("Concept animation", "Simulated from the scene"); ?tag=off hides them all. */
export const tagsOn = params.get('tag') !== 'off'

const director = createDirector({
  sequences,
  capture: captureMode,
  tags: tagsOn,
  // Capture mode: commit object moves at once, so the frame that is drawn next shows them.
  commit: change => { if (captureMode) flushSync(change); else change() },
  onActiveChange: active => {
    if (typeof window === 'undefined') return
    if (active) window.addEventListener('keydown', onKey)
    else window.removeEventListener('keydown', onKey)
  },
})

/** Start (or restart) a sequence from the beginning. Shift+D (no name) replays the current one, or raise-hand. */
export function playDemo(name?: DemoName) { director.play(name ?? (director.playing() as DemoName | null) ?? 'raise-hand') }
/** Stop any sequence and give control back to the user. */
export function stopDemo() { director.stop() }

export interface DemoControls {
  play(name?: DemoName): void
  stop(): void
  /** Length of a sequence in seconds. */
  duration(name?: DemoName): number
  /** Jump to t seconds into the current sequence. */
  seek(t: number): void
  /** Pause live playback and move by dt seconds. */
  step(dt: number): void
  /** Seconds into the current sequence. */
  time(): number
  names: readonly DemoName[]
  capture: boolean
  /** The live director state (e.g. state.advance(ms) renders one frame in capture mode). */
  state: typeof demoState
}

declare global { interface Window { __wallwaveDemo?: DemoControls } }

if (typeof window !== 'undefined') {
  window.__wallwaveDemo = {
    play: playDemo,
    stop: stopDemo,
    duration: name => director.duration(name ?? director.playing() ?? 'raise-hand'),
    seek: t => director.seek(t),
    step: dt => director.step(dt),
    time: () => director.time(),
    names: demoNames,
    capture: captureMode,
    state: demoState,
  }
}
