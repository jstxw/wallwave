import { Euler, Quaternion, Vector3 } from 'three'
import { localToWorld, pose, type SceneConfig, type Vec3, type SceneObject } from './model'
export interface PropagationPath { id: string; targetId?: string; kind?: 'direct' | 'reflected' | 'transmitted'; label?: string; gainDb?: number; coefficient?: [number, number]; interactions?: number[]; points: Vec3[]; lengthM: number; delayNs: number; wallCrossings?: number; illustrativeLossDb?: number }
export interface PropagationResult { backend: 'Illustrative propagation' | 'Sionna RT'; paths: PropagationPath[]; totalPaths?: number; probes?: { id: string; position: Vec3 }[]; metadata?: { version: string; variant: string; elapsedMs: number; geometry: string } }
export interface PropagationBackend { calculate(config: SceneConfig): PropagationResult }
// Slab intersection against finite oriented boxes. Visibility does not remove physics.
/** The solid boxes of a wall in world space: one box, or each piece of a multi-piece wall (same rotation as the wall). */
export function wallParts(wall: SceneObject): { center: Vec3; rotation: Vec3; dimensions: Vec3 }[] {
  if (!wall.segments?.length) return [{ center: [...wall.position] as Vec3, rotation: wall.rotation, dimensions: wall.dimensions }]
  const q = new Quaternion().setFromEuler(new Euler(...wall.rotation))
  return wall.segments.map(seg => ({
    center: new Vector3(...seg.position).applyQuaternion(q).add(new Vector3(...wall.position)).toArray() as Vec3,
    rotation: wall.rotation, dimensions: seg.dimensions,
  }))
}
function intersectsBox(a: Vec3, b: Vec3, center: Vec3, rotation: Vec3, dimensions: Vec3): boolean {
  // Invert the full rotation, not Euler angles individually.
  const inverse = new Quaternion().setFromEuler(new Euler(...rotation)).invert()
  const origin = new Vector3(...center)
  const toLocal = (p: Vec3) => new Vector3(...p).sub(origin).applyQuaternion(inverse)
  const start = toLocal(a).toArray(), end = toLocal(b).toArray()
  let lo = 0, hi = 1
  for (let axis = 0; axis < 3; axis++) {
    const half = dimensions[axis] / 2, delta = end[axis] - start[axis]
    if (Math.abs(delta) < 1e-9) { if (Math.abs(start[axis]) > half) return false; continue }
    let t0 = (-half - start[axis]) / delta, t1 = (half - start[axis]) / delta
    if (t0 > t1) [t0, t1] = [t1, t0]
    lo = Math.max(lo, t0); hi = Math.min(hi, t1)
    if (lo > hi) return false
  }
  return true
}
/** True when the segment a→b passes through any solid part of the wall (doorways let it through). */
export function intersectsWall(a: Vec3, b: Vec3, wall: SceneObject): boolean {
  return wallParts(wall).some(part => intersectsBox(a, b, part.center, part.rotation, part.dimensions))
}
export const illustrative: PropagationBackend = {
  calculate(config) {
    const tx = localToWorld([0, 0.25, 0], config.objects.tx), rx = localToWorld([0, 0.22, 0], config.objects.rx)
    const hand = localToWorld(pose(config.gesture, config.animationTime).reflection, config.objects.person)
    const path = (id: PropagationPath['id'], points: Vec3[]): PropagationPath => {
      let lengthM = 0, wallCrossings = 0
      for (let i = 1; i < points.length; i++) {
        lengthM += new Vector3(...points[i]).distanceTo(new Vector3(...points[i - 1]))
        if (config.wall.enabled && intersectsWall(points[i - 1], points[i], config.objects.wall)) wallCrossings++
      }
      return { id, points, lengthM, delayNs: lengthM / 299792458 * 1e9, wallCrossings, illustrativeLossDb: wallCrossings * config.wall.illustrativeLossDb }
    }
    return { backend: 'Illustrative propagation', paths: [path('direct', [tx, rx]), path('reflected', [tx, hand, rx])] }
  },
}
