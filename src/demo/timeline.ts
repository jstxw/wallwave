// The timeline under the scripted video sequences: easing, keyframe tracks, and the Director that plays a sequence.
// A sequence is a pure function of its time t (see kit.ts), so the same t always gives the same frame: a recording can
// step through it frame by frame, and a replay starts from exactly the same state. The Director plays it on
// requestAnimationFrame (live) or only when stepped (capture), and writes each frame into the shared state (./store).
import type { Vec3 } from '../model'
import { demoState, emitDemoFrame, initialDemoState, notifyDemo, type DemoFrame, type Layout } from './store'

// ---------- Easing ----------

export type Easing = (x: number) => number
export const easings = {
  linear: x => x,
  in: x => x * x * x,
  out: x => 1 - (1 - x) ** 3,
  inOut: x => x < 0.5 ? 4 * x * x * x : 1 - (2 - 2 * x) ** 3 / 2,
  /** Smootherstep: no jump in speed or acceleration at either end. The default. */
  smooth: x => x * x * x * (x * (6 * x - 15) + 10),
  sine: x => (1 - Math.cos(Math.PI * x)) / 2,
} satisfies Record<string, Easing>
export type EasingName = keyof typeof easings

const clamp01 = (x: number) => x < 0 ? 0 : x > 1 ? 1 : x

// ---------- Tracks ----------

export interface Key<T> {
  /** Seconds from the start of the sequence. Keys are sorted by `at`; two keys at the same time make a cut. */
  at: number
  value: T
  /** How the value moves from the previous key to this one. Default: 'smooth'. */
  ease?: EasingName
  /** Vec3 tracks: a control point that bends the move from the previous key into a curve (quadratic Bézier). */
  via?: Vec3
}
export type Track<T> = readonly Key<T>[]

/** The keys around t and the eased progress between them (holds the first value before, the last after). */
function locate<T>(track: Track<T>, t: number): { a: Key<T>; b: Key<T>; e: number } {
  if (!track.length) throw new Error('A track needs at least one key')
  let i = 0
  while (i + 1 < track.length && track[i + 1].at <= t) i++
  const a = track[i], b = track[i + 1]
  if (!b || t <= a.at) return { a, b: a, e: 0 }
  return { a, b, e: easings[b.ease ?? 'smooth'](clamp01((t - a.at) / (b.at - a.at))) }
}

export function sample(track: Track<number>, t: number): number {
  const { a, b, e } = locate(track, t)
  return a.value + (b.value - a.value) * e
}

export function sampleVec3(track: Track<Vec3>, t: number): Vec3 {
  const { a, b, e } = locate(track, t)
  const p = a.value, q = b.value, v = b.via
  if (!v || a === b) return [p[0] + (q[0] - p[0]) * e, p[1] + (q[1] - p[1]) * e, p[2] + (q[2] - p[2]) * e]
  const u = 1 - e
  return [u * u * p[0] + 2 * u * e * v[0] + e * e * q[0], u * u * p[1] + 2 * u * e * v[1] + e * e * q[1], u * u * p[2] + 2 * u * e * v[2] + e * e * q[2]]
}

// ---------- Sequences and playback ----------

export interface Sequence {
  name: string
  duration: number
  /** Corner tag while it plays (e.g. "Concept animation"), or null. */
  tag: string | null
  /** The frame at t seconds. Pure: after the end the last frame holds while the scene clock keeps running. */
  evaluate(t: number): DemoFrame
}
/** What a sequence needs to know about the screen. */
export interface SequenceContext { aspect: number }
export type SequenceBuilder = (context: SequenceContext) => Sequence

export interface DirectorOptions {
  sequences: Record<string, SequenceBuilder>
  /** Capture mode: time moves only through seek() / step(), never on its own. */
  capture?: boolean
  /** Show the sequences' tags (false with ?tag=off). */
  tags?: boolean
  /** Playback speed: 2 plays twice as fast, 0.5 half as fast (?speed=). Clamped to 0.1–8. */
  rate?: number
  aspect?: () => number
  now?: () => number
  requestFrame?: (callback: (now: number) => void) => number
  cancelFrame?: (id: number) => void
  /** Runs a scene config change (capture mode: flushSync, so it is drawn in the same frame). */
  commit?: (change: () => void) => void
  /** Called when playback starts and stops, e.g. to listen for Escape while a sequence plays. */
  onActiveChange?: (active: boolean) => void
}

export interface Director {
  /** Start (or restart) a sequence from t = 0, from a clean state. */
  play(name: string): void
  /** Stop and give control back: the director state goes back to its defaults and the user's scene comes back. */
  stop(): void
  /** Jump to t seconds (live playback carries on from there). */
  seek(t: number): void
  /** Pause live playback and move t by dt seconds. */
  step(dt: number): void
  duration(name: string): number
  /** Seconds into the current sequence. */
  time(): number
  /** The current sequence's name, or null. */
  playing(): string | null
  /** True once t has reached the end (the last shot holds, the waves keep moving). */
  ended(): boolean
}

/** Back to the defaults, keeping what the Scene owns (its hooks). */
function resetState() {
  const { advance, scene } = demoState
  Object.assign(demoState, initialDemoState(), { advance, scene })
}

/** What React shows that is not updated in place every frame: when this changes, subscribers re-render. */
const shape = (f: DemoFrame) => [f.callout?.text, f.callout?.anchor, f.strip?.anchor, f.caption?.text, f.beams.length, f.dim > 0, f.stage.map(s => s.kind).join()].join('|')

export function createDirector(options: DirectorOptions): Director {
  const now = options.now ?? (() => performance.now())
  const rate = Math.min(8, Math.max(0.1, options.rate ?? 1))
  const requestFrame = options.requestFrame ?? (cb => requestAnimationFrame(cb))
  const cancelFrame = options.cancelFrame ?? (id => cancelAnimationFrame(id))
  const commit = options.commit ?? (change => change())
  const aspect = options.aspect ?? (() => typeof window === 'undefined' ? 16 / 9 : window.innerWidth / Math.max(1, window.innerHeight))
  let sequence: Sequence | null = null, t = 0, startedAt = 0, frame = 0, live = false
  let saved: NonNullable<typeof demoState.scene>['config'] | null = null, shown: Layout | null = null, lastShape = ''

  const build = (id: string) => {
    const builder = options.sequences[id]
    if (!builder) throw new Error(`Unknown sequence "${id}". Known: ${Object.keys(options.sequences).join(', ')}`)
    return builder({ aspect: aspect() })
  }

  /** Write the frame at t into the director state (and the objects into the scene when they move). */
  const apply = () => {
    if (!sequence) return
    const f = sequence.evaluate(t), was = demoState.callout
    Object.assign(demoState, { time: t, clock: f.clock, camera: f.camera, pose: f.pose, disturbance: f.disturbance, disturbanceFront: f.disturbanceFront, rxPulse: f.rxPulse, beams: f.beams, strip: f.strip, caption: f.caption, stage: f.stage, dim: f.dim })
    // While the same callout shows, update it in place (live for anyone holding it).
    if (f.callout && was && was.text === f.callout.text && was.anchor === f.callout.anchor) was.opacity = f.callout.opacity
    else demoState.callout = f.callout
    const scene = demoState.scene, layout = f.layout
    if (layout && layout !== shown && scene) {
      shown = layout
      commit(() => scene.setConfig(c => ({ ...c, preset: layout.preset, objects: layout.objects, wall: { ...c.wall, visible: true, enabled: true } })))
    }
    const next = shape(f)
    if (next !== lastShape) { lastShape = next; notifyDemo() }
    emitDemoFrame()
  }

  const tick = (stamp: number) => {
    if (!live || !sequence) return
    t = Math.max(0, (stamp - startedAt) / 1000 * rate)
    apply()
    frame = requestFrame(tick)
  }
  const stopLoop = () => { live = false; cancelFrame(frame) }

  return {
    play(id) {
      const next = build(id)
      stopLoop()
      if (!demoState.active) saved = demoState.scene?.config ?? null // a replay keeps the user's own scene
      resetState()
      sequence = next; t = 0; shown = null; lastShape = ''
      Object.assign(demoState, { active: true, uiHidden: true, tag: options.tags === false ? null : next.tag, sequence: id, duration: next.duration, sample: (time: number) => next.evaluate(time) })
      apply()
      notifyDemo()
      options.onActiveChange?.(true)
      if (!options.capture) { live = true; startedAt = now(); frame = requestFrame(tick) }
    },
    stop() {
      const wasActive = demoState.active, scene = demoState.scene, restore = saved
      stopLoop()
      sequence = null; t = 0; saved = null; shown = null; lastShape = ''
      resetState()
      if (restore && scene) commit(() => scene.setConfig(restore))
      notifyDemo()
      emitDemoFrame()
      if (wasActive) options.onActiveChange?.(false)
    },
    seek(time) {
      if (!sequence) return
      t = Math.max(0, time)
      apply()
      if (live) startedAt = now() - t * 1000 / rate
    },
    step(dt) {
      if (!sequence) return
      stopLoop()
      t = Math.max(0, t + dt * rate)
      apply()
    },
    duration: id => build(id).duration / rate, // wall-clock seconds at this speed
    time: () => t,
    playing: () => sequence?.name ?? null,
    ended: () => !!sequence && t >= sequence.duration,
  }
}
