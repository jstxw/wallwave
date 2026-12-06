// The "director" for scripted, replayable video sequences (src/demo/). A sequence writes this state every frame;
// the Scene and the App read it. Reading never triggers React renders: the Scene reads it in useFrame. React UI that
// needs to react (hiding panels) subscribes with useDemo().
import { useSyncExternalStore, type Dispatch, type SetStateAction } from 'react'
import type { Gesture, ObjectId, Preset, SceneConfig, SceneObject, Vec3 } from '../model'

/** The four ways the signal gets from the transmitter to the receiver in the sequences (src/demo/signal.ts). */
export type PathKind = 'direct' | 'wall' | 'floor' | 'hand'
/** A highlighted path: line brightness, where its travelling pulse is (0..1 from transmitter to receiver), its label. */
export interface Beam { kind: PathKind; glow: number; pulse: number | null; label: string | null; labelOpacity: number }
/** One element of the 2D explainer stage (src/demo/stage.tsx): its kind, its own progress 0..1, and its settings. */
export interface StageItem { kind: string; p: number; opacity: number; [setting: string]: unknown }
/** Where the objects are: a layout, possibly part-way between two. */
export interface Layout { preset: Preset; objects: Record<ObjectId, SceneObject> }

export interface DemoState {
  /** A scripted sequence is playing (or paused mid-way). */
  active: boolean
  /** Hide the floating panels and top bar for a clean video frame. */
  uiHidden: boolean
  /** Scene time in seconds while active: drives waves, pose and every animation instead of the Scene's own clock. */
  clock: number
  /** Camera override while active: the Scene places the camera here (orbit controls off). */
  camera: null | { position: Vec3; target: Vec3; fov?: number }
  /** Person pose override: gesture + time within it. */
  pose: null | { gesture: Gesture; time: number }
  /** 0..1: how strongly the hand disturbs the Wi-Fi field (stronger hand ripples, visible disturbance travelling outward). */
  disturbance: number
  /** 0..1: the receiver "reading" the signal (glow / pulse on the receiver). */
  rxPulse: number
  /** A label shown next to an object (e.g. "Person raised hand" at the receiver). */
  callout: null | { text: string; anchor: ObjectId; opacity: number }
  /** Small corner tag shown during sequences ("Concept animation"); null hides it. */
  tag: string | null
  /** Deterministic capture: set by the Scene when the recorder drives frames itself (R3F advance). */
  advance: null | ((timestampMs: number) => void)
  /**
   * Metres from the hand that the disturbance has reached so far: a front that spreads out (through the wall) towards
   * the receiver. 0 until it starts. The extra hand ripples belong inside this radius, with a soft leading edge.
   */
  disturbanceFront: number
  /** Highlighted propagation paths (drawn by DemoScene3D). */
  beams: Beam[]
  /** The computed signal strip next to an object; open 0..1 unfolds it. */
  strip: null | { anchor: ObjectId; open: number }
  /** A plain caption at the bottom of the screen. */
  caption: null | { text: string; opacity: number }
  /** 2D explainer elements drawn over the room. */
  stage: StageItem[]
  /** 0..1: how much the room fades behind the 2D stage. */
  dim: number
  /** Set by the Scene: the app's scene config and its setter, so sequences can move objects (restored afterwards). */
  scene: null | { config: SceneConfig; setConfig: Dispatch<SetStateAction<SceneConfig>> }
  /** The sequence's frame at any time t (pure): the strip uses it to draw the signal for past moments. */
  sample: null | ((t: number) => DemoFrame)
  /** Name of the sequence that is playing, or null. */
  sequence: string | null
  /** Seconds into the sequence (keeps counting after the end, while the last shot holds). */
  time: number
  /** Length of the sequence, in seconds. */
  duration: number
}

export const initialDemoState = (): DemoState => ({
  active: false, uiHidden: false, clock: 0, camera: null, pose: null, disturbance: 0, rxPulse: 0, callout: null,
  tag: null, advance: null, disturbanceFront: 0, beams: [], strip: null, caption: null, stage: [], dim: 0, scene: null,
  sample: null, sequence: null, time: 0, duration: 0,
})

/** One frame of a sequence: the moving parts of DemoState, plus where the objects are. */
export type DemoFrame = Pick<DemoState, 'clock' | 'camera' | 'pose' | 'disturbance' | 'disturbanceFront' | 'rxPulse' |
  'callout' | 'beams' | 'strip' | 'caption' | 'stage' | 'dim'> & { layout: Layout | null }

/** Mutable on purpose: sequences write it every frame and the Scene reads it in useFrame. */
export const demoState: DemoState = initialDemoState()

const listeners = new Set<() => void>()
let version = 0
/** Call after changing fields React UI cares about (active, uiHidden, callout, tag) so subscribers re-render. */
export function notifyDemo() { version++; listeners.forEach(l => l()) }

/** React hook: re-renders when notifyDemo() is called. Returns the live state. */
export function useDemo(): DemoState {
  useSyncExternalStore(fn => { listeners.add(fn); return () => listeners.delete(fn) }, () => version)
  return demoState
}

const frameListeners = new Set<() => void>()
/**
 * Runs `fn` right after a sequence writes each frame (synchronously, before the Scene renders it), for UI that follows
 * per-frame values without React renders, e.g. the callout's fade. Returns an unsubscribe function.
 */
export function onDemoFrame(fn: () => void) { frameListeners.add(fn); return () => { frameListeners.delete(fn) } }
export function emitDemoFrame() { frameListeners.forEach(l => l()) }
