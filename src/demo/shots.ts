// Named camera shots for the sequences, worked out from where the objects are.
import { makeScene, type ObjectId, type SceneObject, type Vec3 } from '../model'

export interface Shot { position: Vec3; target: Vec3; fov: number }
export type ShotName = 'wide' | 'room' | 'receiver' | 'over-person' | 'person' | 'overview'

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const mix = (a: Vec3, b: Vec3, k: number): Vec3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
/** Offset at `distance` m, `azimuth` degrees round from +z towards +x, `elevation` degrees up. */
export const orbit = (distance: number, azimuth: number, elevation: number): Vec3 => {
  const a = azimuth * Math.PI / 180, e = elevation * Math.PI / 180
  return [distance * Math.cos(e) * Math.sin(a), distance * Math.sin(e), distance * Math.cos(e) * Math.cos(a)]
}

/** The app's opening camera (Camera in Scene.tsx): as is on wide screens, pulled back on narrow ones. */
export function defaultShot(aspect: number): Shot {
  const k = Math.max(1, 1.2 / aspect)
  return { position: [10 * k, 8.5 * k, 12 * k], target: [-0.2, 0.6, 0], fov: 42 }
}

export function shotFor(name: ShotName, aspect: number, objects: Record<ObjectId, SceneObject> = makeScene('through-wall').objects): Shot {
  const narrow = Math.sqrt(Math.max(1, 1.2 / aspect)), lens = (fov: number) => Math.min(42, fov * narrow)
  const wide = defaultShot(aspect)
  const room: Shot = { position: mix(wide.position, wide.target, 0.12), target: wide.target, fov: 39 }
  // Over the wall from the person's side: the opening view turned a little and zoomed in on the receiver.
  const at = add(objects.rx.position, [0, 0.4, 0])
  const receiver: Shot = { position: add(at, orbit(6.8, 53, 28)), target: at, fov: lens(29) }
  switch (name) {
    case 'wide': return wide
    case 'room': return room
    case 'receiver': return receiver
    // Behind the person, looking over the wall at the receiver: the person, the wall and the receiver in one frame.
    case 'over-person': return { position: mix(room.position, receiver.position, 0.5), target: mix(room.target, receiver.target, 0.5), fov: (room.fov + receiver.fov) / 2 }
    case 'person': { const p = add(objects.person.position, [0, 1.35, 0]); return { position: add(p, orbit(5.4 * narrow, 38, 16)), target: p, fov: 36 } }
    case 'overview': return { position: add([-0.3, 0.6, 0.4], orbit(16.5 * narrow, 36, 46)), target: [-0.3, 0.6, 0.4], fov: 38 }
  }
}
