import { Euler, Vector3 } from 'three'
export type Vec3 = [number, number, number]
export type ObjectId = 'tx' | 'rx' | 'person' | 'wall'
export type Gesture = 'clap' | 'sweep' | 'push-pull' | 'circle' | 'raise-hand' | 'wave'
export type Preset = 'same-room' | 'through-wall' | 'changed-room' | 'new-space'
/** One solid box of a wall made of several pieces, in the wall's own frame (x = thickness, y = up, z = along the wall). */
export interface WallSegment { position: Vec3; dimensions: Vec3 }
export interface SceneObject {
  id: ObjectId; role: 'transmitter' | 'receiver' | 'subject' | 'obstacle'; position: Vec3; rotation: Vec3; dimensions: Vec3
  /** Walls only: when set, the wall is these boxes (e.g. an L-shape with a doorway) instead of one box of `dimensions`. */
  segments?: WallSegment[]
}
export interface SceneConfig { version: 1; preset: Preset; objects: Record<ObjectId, SceneObject>; gesture: Gesture; animationTime: number; playing: boolean; wall: { visible: boolean; enabled: boolean; material: string; illustrativeLossDb: number }; frequencyGHz: number }
export const names: Record<ObjectId, string> = { tx: 'Transmitter', rx: 'Receiver', person: 'Person', wall: 'Wall' }
export const gestures: Record<Gesture, string> = { clap: 'Clap', sweep: 'Arm sweep', 'push-pull': 'Push / pull', circle: 'Draw a circle', 'raise-hand': 'Raise hand', wave: 'Wave' }
export function makeScene(preset: Exclude<Preset, 'new-space'> = 'through-wall'): SceneConfig {
  const o = (id: ObjectId, role: SceneObject['role'], position: Vec3, dimensions: Vec3): SceneObject => ({ id, role, position, dimensions, rotation: [0, 0, 0] })
  const objects = { tx: o('tx', 'transmitter', [-3.7, 1.05, 2.4], [0.8, 0.22, 0.52]), rx: o('rx', 'receiver', [-3.4, 1.05, -2.4], [0.65, 0.42, 0.38]), person: o('person', 'subject', [2.5, 0, 0.5], [0.65, 2.05, 0.4]), wall: o('wall', 'obstacle', [0, 1.55, 0], [0.2, 3.1, 7.2]) }
  if (preset === 'same-room') { objects.person.position = [-2, 0, 0]; objects.wall.position = [2, 1.55, 0] }
  if (preset === 'changed-room') {
    // A clearly different room: router high on a shelf, receiver low on a desk at the other end, an L-shaped wall with a
    // doorway, turned ~43° and off-centre, and the person in the far corner facing it. Still: direct path clear, hand bounce crosses
    // the wall twice (checked for every gesture and time).
    objects.tx.position = [-4.2, 2.1, 2.2]; objects.tx.rotation = [0, 0.6, 0]
    objects.rx.position = [-1.2, 0.75, 3.6]; objects.rx.rotation = [0, 2.6, 0]
    objects.person.position = [3.4, 0, -2.6]; objects.person.rotation = [0, -0.8, 0]
    objects.wall.position = [1.0, 1.3, -0.2]; objects.wall.rotation = [0, 0.75, 0]; objects.wall.dimensions = [0.35, 2.6, 6.2]
    // An L-shaped wall with a doorway (wall frame: x = thickness, y = up from the wall's centre, z = along the wall).
    // The doorway is 1.0 m wide and 2.05 m tall; the return wall turns 90° at the far end into the person's room.
    objects.wall.segments = [
      { position: [0, 0, -2.85], dimensions: [0.35, 2.6, 0.5] },      // main wall, beyond the door
      { position: [0, 1.025, -2.1], dimensions: [0.35, 0.55, 1.0] },  // lintel above the doorway
      { position: [0, 0, 0.75], dimensions: [0.35, 2.6, 4.7] },       // main wall, between radios and person
      { position: [1.0125, 0, -2.925], dimensions: [2.375, 2.6, 0.35] }, // return wall (the L)
    ]
  }
  return { version: 1, preset, objects, gesture: 'clap', animationTime: 0, playing: true, wall: { visible: true, enabled: true, material: 'Generic partition (illustrative)', illustrativeLossDb: 6 }, frequencyGHz: 5.8 }
}
export function localToWorld(point: Vec3, object: SceneObject): Vec3 {
  return new Vector3(...point).applyEuler(new Euler(...object.rotation)).add(new Vector3(...object.position)).toArray() as Vec3
}
export function pose(gesture: Gesture, time: number) {
  if (gesture === 'raise-hand') return raiseHand(time)
  if (gesture === 'wave') return wave(time)
  const t = time * 2.3, s = Math.sin(t), c = Math.cos(t)
  let left: Vec3 = [-0.5, 1.2, 0.5], right: Vec3 = [0.5, 1.2, 0.5]
  if (gesture === 'clap') { const spread = 0.06 + (s + 1) * 0.32; left = [-spread, 1.45, 0.48]; right = [spread, 1.45, 0.48] }
  if (gesture === 'sweep') { right = [0.3 + 0.54 * s, 1.45, 0.55 + 0.13 * c]; left = [-0.38, 0.88, 0.1] }
  if (gesture === 'push-pull') { left = [-0.28, 1.35, 0.35 + 0.25 * (s + 1)]; right = [0.28, 1.35, 0.35 + 0.25 * (s + 1)] }
  if (gesture === 'circle') { right = [0.32 + 0.28 * c, 1.4 + 0.28 * s, 0.55]; left = [-0.38, 0.88, 0.1] }
  const elbow = (shoulder: Vec3, hand: Vec3, side: number): Vec3 => [(shoulder[0] + hand[0]) / 2 + side * 0.16, (shoulder[1] + hand[1]) / 2 - 0.2, (shoulder[2] + hand[2]) / 2]
  const ls: Vec3 = [-0.28, 1.55, 0], rs: Vec3 = [0.28, 1.55, 0]
  return { left: [ls, elbow(ls, left, -1), left], right: [rs, elbow(rs, right, 1), right], reflection: right }
}
/**
 * Raise hand, on a 4.6 s loop: the right hand rises from the side, out and up, to straight above the head (0–1.4 s),
 * holds (to 2.6 s), comes down (to 3.8 s) and rests. The left arm hangs. Elbows bend naturally (two-bone reach).
 */
function raiseHand(time: number) {
  const k = ((time % 4.6) + 4.6) % 4.6, ease = (x: number) => x * x * (3 - 2 * x)
  const p = k < 1.4 ? ease(k / 1.4) : k < 2.6 ? 1 : k < 3.8 ? 1 - ease((k - 2.6) / 1.2) : 0
  // Angle from hanging straight down (12° → 186°, just past vertical towards the head), and the side it swings out to
  // (45° between out and forward at rest, then out to the side, then a touch forward overhead).
  const a = (12 + 174 * p) * Math.PI / 180, b = (45 - 55 * p) * Math.PI / 180
  const right = arm([0.28, 1.55, 0], [Math.sin(a) * Math.cos(b), -Math.cos(a), Math.sin(a) * Math.sin(b)], 0.685 - 0.02 * p - 0.04 * Math.sin(Math.PI * p), [0.3 + 0.7 * p, -0.2 + 0.2 * p, -1 + 0.7 * p])
  const rest = 12 * Math.PI / 180, out = Math.SQRT1_2 * Math.sin(rest)
  const left = arm([-0.28, 1.55, 0], [-out, -Math.cos(rest), out], 0.685, [-0.3, -0.2, -1])
  return { left, right, reflection: right[2] }
}
/**
 * Wave, on a 3.6 s loop: the right hand comes up beside the head (0–0.6 s), waves three times from the elbow, goes
 * back down (2.6–3.2 s) and rests. The left arm hangs.
 */
function wave(time: number) {
  const k = ((time % 3.6) + 3.6) % 3.6, ease = (x: number) => x * x * (3 - 2 * x)
  const up = k < 0.6 ? ease(k / 0.6) : k < 2.6 ? 1 : k < 3.2 ? 1 - ease((k - 2.6) / 0.6) : 0
  const swing = 0.55 * Math.sin(Math.PI * Math.min(1, Math.max(0, (k - 0.6) / 2))) * Math.sin(3 * Math.PI * (k - 0.6))
  const rest: Vec3 = [0.381, 0.88, 0.101], raised: Vec3 = [0.58 + 0.35 * Math.sin(swing), 1.52 + 0.35 * Math.cos(swing), 0.16]
  const shoulder: Vec3 = [0.28, 1.55, 0], hand = rest.map((r, i) => r + (raised[i] - r) * up - shoulder[i])
  const reach = Math.hypot(hand[0], hand[1], hand[2])
  const right = arm(shoulder, [hand[0] / reach, hand[1] / reach, hand[2] / reach], reach, [0.3 + 0.7 * up, -0.2 - 0.3 * up, -1 + 0.7 * up])
  const out = Math.SQRT1_2 * Math.sin(12 * Math.PI / 180)
  return { left: arm([-0.28, 1.55, 0], [-out, -Math.cos(12 * Math.PI / 180), out], 0.685, [-0.3, -0.2, -1]), right, reflection: right[2] }
}
/** Shoulder, elbow and hand for a hand `reach` m from the shoulder along unit `dir`, the elbow bent towards `pole`. */
function arm(shoulder: Vec3, dir: Vec3, reach: number, pole: Vec3): Vec3[] {
  const upper = 0.34, fore = 0.35
  const along = (upper * upper - fore * fore + reach * reach) / (2 * reach), bend = Math.sqrt(Math.max(0, upper * upper - along * along))
  const d = pole[0] * dir[0] + pole[1] * dir[1] + pole[2] * dir[2]
  const side = [pole[0] - d * dir[0], pole[1] - d * dir[1], pole[2] - d * dir[2]], n = Math.hypot(side[0], side[1], side[2]) || 1
  const at = (i: number) => shoulder[i] + dir[i] * along + side[i] / n * bend
  return [shoulder, [at(0), at(1), at(2)], [shoulder[0] + dir[0] * reach, shoulder[1] + dir[1] * reach, shoulder[2] + dir[2] * reach]]
}
