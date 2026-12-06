import { Euler, Vector3 } from 'three'
export type Vec3 = [number, number, number]
export type ObjectId = 'tx' | 'rx' | 'person' | 'wall'
export type Gesture = 'clap' | 'sweep' | 'push-pull' | 'circle'
export type Preset = 'same-room' | 'through-wall' | 'changed-room' | 'new-space'
export interface SceneObject { id: ObjectId; role: 'transmitter' | 'receiver' | 'subject' | 'obstacle'; position: Vec3; rotation: Vec3; dimensions: Vec3 }
export interface SceneConfig { version: 1; preset: Preset; objects: Record<ObjectId, SceneObject>; gesture: Gesture; animationTime: number; playing: boolean; wall: { visible: boolean; enabled: boolean; material: string; illustrativeLossDb: number }; frequencyGHz: number }
export const names: Record<ObjectId, string> = { tx: 'Transmitter', rx: 'Receiver', person: 'Participant', wall: 'Partition wall' }
export const gestures: Record<Gesture, string> = { clap: 'Clap', sweep: 'Arm sweep', 'push-pull': 'Push / pull', circle: 'Draw a circle' }
export function makeScene(preset: Exclude<Preset, 'new-space'> = 'through-wall'): SceneConfig {
  const o = (id: ObjectId, role: SceneObject['role'], position: Vec3, dimensions: Vec3): SceneObject => ({ id, role, position, dimensions, rotation: [0, 0, 0] })
  const objects = { tx: o('tx', 'transmitter', [-3.7, 1.05, 2.4], [0.8, 0.22, 0.52]), rx: o('rx', 'receiver', [-3.4, 1.05, -2.4], [0.65, 0.42, 0.38]), person: o('person', 'subject', [2.5, 0, 0.5], [0.65, 2.05, 0.4]), wall: o('wall', 'obstacle', [0, 1.55, 0], [0.2, 3.1, 7.2]) }
  if (preset === 'same-room') { objects.person.position = [-2, 0, 0]; objects.wall.position = [2, 1.55, 0] }
  if (preset === 'changed-room') { objects.tx.position = [-4, 1.05, -3]; objects.rx.position = [-1.7, 1.3, 2.9]; objects.person.position = [3, 0, -1.2]; objects.wall.rotation = [0, 0.3, 0]; objects.wall.dimensions = [0.3, 2.7, 6.5]; objects.wall.position = [0.3, 1.35, 0] }
  return { version: 1, preset, objects, gesture: 'clap', animationTime: 0, playing: true, wall: { visible: true, enabled: true, material: 'Generic partition (illustrative)', illustrativeLossDb: 6 }, frequencyGHz: 5.8 }
}
export function localToWorld(point: Vec3, object: SceneObject): Vec3 {
  return new Vector3(...point).applyEuler(new Euler(...object.rotation)).add(new Vector3(...object.position)).toArray() as Vec3
}
export function pose(gesture: Gesture, time: number) {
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
