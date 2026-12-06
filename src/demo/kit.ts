// The sequence kit: a sequence is a short list of beats, each a reusable primitive with a start, an end and easing.
//   defineSequence({ name, duration, tag, beats: [shot('wide', 0), gesture('raise-hand', 1, 2.4), …] })
// Beats are compiled once (camera moves, object glides and gestures chain on from whatever came before) into one pure
// evaluate(t), so every frame can be computed on its own: live, replayed, or recorded frame by frame.
import { makeScene, type Gesture, type ObjectId, type Preset, type SceneObject, type Vec3 } from '../model'
import { endpoints, pathKinds, pathLabels } from './signal'
import { shotFor, type Shot, type ShotName } from './shots'
import type { Beam, DemoFrame, Layout, PathKind } from './store'
import { easings, sample, sampleVec3, type EasingName, type Key, type SequenceBuilder } from './timeline'

const clamp01 = (x: number) => x < 0 ? 0 : x > 1 ? 1 : x
/** Eased progress of t through [t0, t1] (a step at t0 when they are equal). */
export const prog = (t: number, t0: number, t1: number, ease: EasingName = 'smooth') => t1 <= t0 ? (t >= t0 ? 1 : 0) : easings[ease](clamp01((t - t0) / (t1 - t0)))
/** 0 → 1 over `fadeIn` s from t0, and back to 0 over `fadeOut` s before t1 (if given). */
export const fade = (t: number, t0: number, t1?: number, fadeIn = 0.5, fadeOut = 0.4) =>
  Math.min(prog(t, t0, t0 + fadeIn, 'out'), t1 === undefined ? 1 : 1 - prog(t, t1 - fadeOut, t1, 'in'))

/** What frame beats can ask about the rest of the sequence while they are compiled. */
export interface Env { aspect: number; layoutAt(t: number): Layout | null; handAt(t: number): Vec3; rxAt(t: number): Vec3 }
type Apply = (f: DemoFrame, t: number) => void
export type Beat =
  | { type: 'shot'; t0: number; t1: number; to: ShotName | Shot | { push: number; fov: number }; ease: EasingName }
  | { type: 'layout'; t0: number; t1: number; ease: EasingName; change: (objects: Record<ObjectId, SceneObject>) => { preset?: Preset; objects: Record<ObjectId, SceneObject> } }
  | { type: 'gesture'; t0: number; t1: number; gesture: Gesture }
  | { type: 'frame'; t0: number; make: (env: Env) => Apply }

// ---------- 3D beats ----------

/** Move the camera to a named (or given) shot over [t0, t1]; t1 = t0 cuts. Shots follow the layout at t1. */
export const shot = (to: ShotName | Shot, t0: number, t1 = t0, ease: EasingName = 'sine'): Beat => ({ type: 'shot', t0, t1, to, ease })
/** Push the camera in by a share `k` of the way to its target, narrowing the lens by `fov` degrees. */
export const push = (t0: number, t1: number, k = 0.05, fov = 0): Beat => ({ type: 'shot', t0, t1, to: { push: k, fov }, ease: 'sine' })
/** Glide every object to a layout (e.g. 'changed-room') over [t0, t1]. */
export const preset = (id: Exclude<Preset, 'new-space'>, t0: number, t1 = t0, ease: EasingName = 'smooth'): Beat =>
  ({ type: 'layout', t0, t1, ease, change: () => ({ preset: id, objects: makeScene(id).objects }) })
/** Glide one object to a new position (and yaw, in radians). */
export const move = (id: ObjectId, position: Vec3, t0: number, t1 = t0, yaw?: number): Beat =>
  ({ type: 'layout', t0, t1, ease: 'smooth', change: o => ({ objects: { ...o, [id]: { ...o[id], position, rotation: yaw === undefined ? o[id].rotation : [0, yaw, 0] } } }) })
/** The person performs a gesture from its start; it holds its last pose after t1. Before any gesture: arms down. */
export const gesture = (id: Gesture, t0: number, t1: number): Beat => ({ type: 'gesture', t0, t1, gesture: id })
const frame = (t0: number, make: (env: Env) => Apply): Beat => ({ type: 'frame', t0, make })

/** The hand disturbs the field: ramps up, sends a disturbed wavefront that reaches the receiver at `arrive`, settles by t1. */
export const disturb = (t0: number, t1: number, { ramp = 2, arrive = t0 + 3, release = 3, settle = 0.3 } = {}) => frame(t0, env => {
  const hand = env.handAt(t0 + ramp), rx = env.rxAt(arrive)
  const speed = Math.hypot(hand[0] - rx[0], hand[1] - rx[1], hand[2] - rx[2]) / Math.max(0.1, arrive - t0)
  return (f, t) => {
    f.disturbance = Math.max(f.disturbance, prog(t, t0, t0 + ramp) * (1 - (1 - settle) * prog(t, t1 - release, t1, 'sine')))
    f.disturbanceFront = Math.max(f.disturbanceFront, Math.max(0, t - t0) * speed)
  }
})
/** The receiver glows as it picks the signal up: up over `attack` s, easing to `settle` by t1. */
export const receiverPulse = (t0: number, t1: number, { attack = 1.2, settle = 0.5 } = {}) => frame(t0, () => (f, t) => {
  f.rxPulse = Math.max(f.rxPulse, prog(t, t0, t0 + attack, 'out') * (1 - (1 - settle) * prog(t, t0 + attack, t1, 'sine')))
})
/** A label at an object (e.g. "Person raised hand" at the receiver). */
export const callout = (text: string, anchor: ObjectId, t0: number, t1?: number) => frame(t0, () => (f, t) => {
  const opacity = fade(t, t0, t1, 0.7)
  if (opacity > 0) f.callout = { text, anchor, opacity }
})
/** A path lights up and a pulse travels along it from the transmitter to the receiver over [t0, t1]; the line stays faintly lit. */
export const pathPulse = (kind: PathKind | 'all', t0: number, t1: number, label: string | null = kind === 'all' ? null : pathLabels[kind]) => frame(t0, () => (f, t) => {
  if (t < t0) return
  for (const k of kind === 'all' ? pathKinds : [kind]) {
    const glow = prog(t, t0, t0 + 0.25, 'out') * (1 - 0.65 * prog(t, t1, t1 + 0.6, 'sine'))
    const pulse = t <= t1 ? easings.inOut((t - t0) / (t1 - t0)) : null
    const labelOpacity = label ? fade(t, t0 + 0.1, t1 + 0.8, 0.3, 0.4) : 0
    const beam = f.beams.find(b => b.kind === k) ?? (f.beams[f.beams.length] = { kind: k, glow: 0, pulse: null, label: null, labelOpacity: 0 } as Beam)
    beam.glow = Math.max(beam.glow, glow)
    if (pulse !== null) beam.pulse = pulse
    if (labelOpacity >= beam.labelOpacity) { beam.label = label; beam.labelOpacity = labelOpacity }
  }
})
/** The computed signal strip next to an object (unfolds at t0). */
export const strip = (anchor: ObjectId, t0: number, t1?: number) => frame(t0, () => (f, t) => {
  const open = fade(t, t0, t1, 0.7)
  if (open > 0) f.strip = { anchor, open }
})
/** A plain caption at the bottom of the screen. */
export const caption = (text: string, t0: number, t1?: number) => frame(t0, () => (f, t) => {
  const opacity = fade(t, t0, t1, 0.4)
  if (opacity > 0) f.caption = { text, opacity }
})

// ---------- 2D beats (drawn on the shared stage, stage.tsx) ----------

/** A stage element: `kind` from stage.tsx, its progress over [t0, t1], shown from t0 until `until` (default: the end). */
export const stage = (kind: string, t0: number, t1: number, settings: Record<string, unknown> = {}, until?: number) => frame(t0, () => (f, t) => {
  const opacity = fade(t, t0, until, 0.35, 0.35)
  if (opacity > 0) f.stage.push({ kind, p: prog(t, t0, t1, (settings.ease as EasingName) ?? 'inOut'), opacity, t, ...settings })
})
/** Fade the room back behind the stage. */
export const dim = (t0: number, t1?: number, level = 1) => frame(t0, () => (f, t) => { f.dim = Math.max(f.dim, level * fade(t, t0, t1, 0.6, 0.6)) })

// ---------- Sequences ----------

export interface SequenceSpec {
  name: string
  duration: number
  /** 'concept': shows something the app does not do (recognition, accuracy, adaptation); none for diagrams and real data. */
  tag?: 'concept'
  /** false for sequences that do not move objects (diagrams over a faded room). */
  room?: boolean
  beats: Beat[]
}

const mixVec = (a: Vec3, b: Vec3, k: number): Vec3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
const turn = (a: number, b: number, k: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k
type Pieces = NonNullable<SceneObject['segments']>
/** A plain wall cut into pieces that line up with a wall made of pieces (all along its length, full height), so one
 *  can morph into the other: a doorway opens, a return wall grows out of the end. */
const piecesLike = (wall: SceneObject, like: Pieces, length: number): Pieces => {
  const k = wall.dimensions[2] / length
  return like.map(s => ({ position: [0, 0, s.position[2] * k], dimensions: [wall.dimensions[0], wall.dimensions[1], s.dimensions[2] * k] }))
}
function mixLayout(a: Layout, b: Layout, k: number): Layout {
  const objects = { ...a.objects }
  for (const id of Object.keys(objects) as ObjectId[]) {
    const p = a.objects[id], q = b.objects[id]
    objects[id] = { ...p, position: mixVec(p.position, q.position, k), rotation: [turn(p.rotation[0], q.rotation[0], k), turn(p.rotation[1], q.rotation[1], k), turn(p.rotation[2], q.rotation[2], k)], dimensions: mixVec(p.dimensions, q.dimensions, k) }
  }
  const wa = a.objects.wall, wb = b.objects.wall
  if (wa.segments || wb.segments) {
    const sa = wa.segments ?? piecesLike(wa, wb.segments!, wb.dimensions[2]), sb = wb.segments ?? piecesLike(wb, wa.segments!, wa.dimensions[2])
    objects.wall.segments = sa.length === sb.length
      ? sa.map((s, i) => ({ position: mixVec(s.position, sb[i].position, k), dimensions: mixVec(s.dimensions, sb[i].dimensions, k) }))
      : k < 0.5 ? wa.segments : wb.segments
  }
  return { preset: k < 0.5 ? a.preset : b.preset, objects }
}

export function defineSequence(spec: SequenceSpec): SequenceBuilder {
  return ({ aspect }) => {
    const beats = [...spec.beats].sort((a, b) => a.t0 - b.t0)
    // Where the objects are: the through-wall room, then each preset() / move() glides on from wherever things are.
    const start: Layout | null = spec.room === false ? null : { preset: 'through-wall', objects: makeScene('through-wall').objects }
    const glides: { t0: number; t1: number; ease: EasingName; from: Layout; to: Layout }[] = []
    const layoutAt = (t: number) => {
      let out = start
      for (const g of glides) { if (t < g.t0) break; out = t >= g.t1 ? g.to : mixLayout(g.from, g.to, prog(t, g.t0, g.t1, g.ease)) }
      return out
    }
    for (const b of beats) if (b.type === 'layout' && start) {
      const from = layoutAt(b.t0)!, change = b.change(from.objects)
      glides.push({ t0: b.t0, t1: b.t1, ease: b.ease, from, to: { preset: change.preset ?? from.preset, objects: change.objects } })
    }
    const objectsAt = (t: number) => (layoutAt(t) ?? { objects: makeScene('through-wall').objects }).objects
    // The person: arms down until the first gesture; each gesture plays from its start and holds its last pose.
    const moves = beats.filter((b): b is Extract<Beat, { type: 'gesture' }> => b.type === 'gesture')
    const poseAt = (t: number) => {
      let out = { gesture: 'raise-hand' as Gesture, time: 0 }
      for (const g of moves) if (t >= g.t0) out = { gesture: g.gesture, time: Math.min(t, g.t1) - g.t0 }
      return out
    }
    // The camera: the opening view unless the sequence cuts elsewhere at 0; each move starts from where it is.
    const position: Key<Vec3>[] = [], target: Key<Vec3>[] = [], fov: Key<number>[] = []
    const cameraAt = (t: number): Shot | null => position.length ? { position: sampleVec3(position, t), target: sampleVec3(target, t), fov: sample(fov, t) } : null
    const shots = beats.filter((b): b is Extract<Beat, { type: 'shot' }> => b.type === 'shot')
    if (!shots.length || shots[0].t0 > 0 || typeof shots[0].to === 'object' && 'push' in shots[0].to) shots.unshift({ type: 'shot', t0: 0, t1: 0, to: 'wide', ease: 'sine' })
    for (const b of shots) {
      const from = cameraAt(b.t0)
      const to = typeof b.to === 'string' ? shotFor(b.to, aspect, objectsAt(b.t1))
        : 'push' in b.to ? { position: mixVec(from!.position, from!.target, b.to.push), target: from!.target, fov: from!.fov - b.to.fov } : b.to
      if (from) { position.push({ at: b.t0, value: from.position }); target.push({ at: b.t0, value: from.target }); fov.push({ at: b.t0, value: from.fov }) }
      position.push({ at: b.t1, value: to.position, ease: b.ease }); target.push({ at: b.t1, value: to.target, ease: b.ease }); fov.push({ at: b.t1, value: to.fov, ease: b.ease })
    }
    const env: Env = {
      aspect, layoutAt,
      handAt: t => { const p = poseAt(t); return endpoints(objectsAt(t), p.gesture, p.time).hand },
      rxAt: t => endpoints(objectsAt(t), 'raise-hand', 0).rx,
    }
    const appliers = beats.flatMap(b => b.type === 'frame' ? [b.make(env)] : [])
    return {
      name: spec.name,
      duration: spec.duration,
      tag: spec.tag === 'concept' ? 'Concept animation' : null,
      evaluate(t) {
        const time = Math.max(0, t), at = Math.min(time, spec.duration)
        const f: DemoFrame = {
          clock: time, camera: cameraAt(at), pose: start ? poseAt(at) : null, disturbance: 0, disturbanceFront: 0, rxPulse: 0,
          callout: null, beams: [], strip: null, caption: null, stage: [], dim: 0, layout: layoutAt(at),
        }
        for (const apply of appliers) apply(f, at)
        return f
      },
    }
  }
}
