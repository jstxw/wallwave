// The signal the sequences show: four paths from the transmitter to the receiver (straight, off the wall, off the
// floor, off the hand) and the channel they make on each subcarrier. Computed from the scene, like the app's
// illustrative model: image sources for the wall and floor bounces, amplitude 1/length, 6 dB lost per wall crossing.
import { localToWorld, makeScene, pose, type Gesture, type ObjectId, type SceneObject, type Vec3 } from '../model'
import { intersectsWall } from '../propagation'
import type { PathKind } from './store'

export const pathKinds: PathKind[] = ['direct', 'wall', 'floor', 'hand']
export const pathLabels: Record<PathKind, string> = { direct: 'Direct', wall: 'Off the wall', floor: 'Off the floor', hand: 'Off the hand' }

export interface SignalPath { kind: PathKind; points: Vec3[]; length: number; amplitude: number }

const WALL_LOSS_DB = 6, C = 299792458
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const along = (a: Vec3, d: Vec3, k: number): Vec3 => [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k]
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/** Antennas and the moving hand, in world space. */
export function endpoints(objects: Record<ObjectId, SceneObject>, gesture: Gesture, time: number) {
  return { tx: localToWorld([0, 0.25, 0], objects.tx), rx: localToWorld([0, 0.22, 0], objects.rx), hand: localToWorld(pose(gesture, time).reflection, objects.person) }
}

/** The wall bounce: mirror the transmitter in the wall face on its side; null if the bounce misses the wall. */
function wallBounce(tx: Vec3, rx: Vec3, wall: SceneObject): Vec3 | null {
  const yaw = wall.rotation[1], n: Vec3 = [Math.cos(yaw), 0, -Math.sin(yaw)], side: Vec3 = [Math.sin(yaw), 0, Math.cos(yaw)]
  const c = wall.position, dt = dot(sub(tx, c), n), dr = dot(sub(rx, c), n), half = wall.dimensions[0] / 2
  if (Math.sign(dt) !== Math.sign(dr) || Math.abs(dt) <= half || Math.abs(dr) <= half) return null
  const face = Math.sign(dt) * half, image = along(tx, n, -2 * (dt - face))
  const ray = sub(rx, image), u = (face - dot(sub(image, c), n)) / dot(ray, n)
  const hit = along(image, ray, u), local = sub(hit, c)
  const inside = u > 0 && u < 1 && Math.abs(dot(local, side)) <= wall.dimensions[2] / 2 && Math.abs(local[1]) <= wall.dimensions[1] / 2
  return inside ? hit : null
}

/** The four paths for this layout and hand position (a bounce that misses has amplitude 0). */
export function signalPaths(objects: Record<ObjectId, SceneObject>, tx: Vec3, rx: Vec3, hand: Vec3): SignalPath[] {
  const make = (kind: PathKind, points: Vec3[]): SignalPath => {
    let length = 0, crossings = 0
    for (let i = 1; i < points.length; i++) {
      length += dist(points[i - 1], points[i])
      if (intersectsWall(points[i - 1], points[i], objects.wall)) crossings++
    }
    return { kind, points, length, amplitude: 10 ** (-WALL_LOSS_DB * crossings / 20) / length }
  }
  const bounce = wallBounce(tx, rx, objects.wall)
  const floorImage: Vec3 = [tx[0], -tx[1], tx[2]], floor = along(floorImage, sub(rx, floorImage), tx[1] / (tx[1] + rx[1]))
  return [
    make('direct', [tx, rx]),
    bounce ? make('wall', [tx, bounce, rx]) : { kind: 'wall', points: [tx, rx], length: dist(tx, rx), amplitude: 0 },
    make('floor', [tx, floor, rx]),
    make('hand', [tx, hand, rx]),
  ]
}

/** Subcarriers shown in the strip: 64 around 5.8 GHz, spread 1.25 MHz apart (wider than Wi-Fi's 0.3125 MHz, so the pattern is easy to see). */
export const SUBCARRIERS = 64
const SPACING = 1.25e6, CENTER = 5.8e9
/** Signal strength on each subcarrier, |Σ aₚ·e^(−j2πfτₚ)|, in dB relative to the direct path. */
export function channel(paths: SignalPath[], out: Float32Array = new Float32Array(SUBCARRIERS), spacing = SPACING) {
  const ref = paths[0].amplitude || 1
  for (let k = 0; k < out.length; k++) {
    const f = CENTER + (k - (out.length - 1) / 2) * spacing
    let re = 0, im = 0
    for (const p of paths) { const phase = -2 * Math.PI * f * p.length / C; re += p.amplitude * Math.cos(phase); im += p.amplitude * Math.sin(phase) }
    out[k] = 20 * Math.log10(Math.max(1e-9, Math.hypot(re, im) / ref))
  }
  return out
}

/**
 * One model input window, as in the trained model (500 time steps × 232 subcarriers, 0.3125 MHz apart): the through-
 * wall room while the person waves, 100 steps a second, in dB. Rows are subcarriers, columns time steps.
 */
export function inputWindow(steps = 500, subcarriers = 232) {
  const objects = makeScene('through-wall').objects, out = new Float32Array(steps * subcarriers), column = new Float32Array(subcarriers)
  for (let i = 0; i < steps; i++) {
    const e = endpoints(objects, 'wave', Math.min(3.2, Math.max(0, i / 100 - 0.9)))
    channel(signalPaths(objects, e.tx, e.rx, e.hand), column, 0.3125e6)
    out.set(column, i * subcarriers)
  }
  return { steps, subcarriers, values: out }
}
