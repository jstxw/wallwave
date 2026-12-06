import { Euler, Matrix4, Quaternion, Vector3 } from 'three'
import { pose, type Gesture, type SceneConfig } from '../model'

/**
 * The scene's own animation clock. It advances every frame while playing and drives the person, the hand's wave and
 * the hand path imperatively (no React renders per frame). App gets the time back a few times a second.
 */
export interface AnimationClock {
  time: number           // animation time, s
  committed: number      // the last time handed back to App (config.animationTime)
  lastCommit: number     // performance.now() of that hand-back
  playing: boolean
  gesture: Gesture
  pose: ReturnType<typeof pose>
  version: number        // bumps whenever the pose changes
  person: Matrix4        // the person's local → world transform
  hand: Vector3          // world position of the moving hand (the reflection point)
}

export function createClock(config: SceneConfig): AnimationClock {
  const clock: AnimationClock = { time: config.animationTime, committed: config.animationTime, lastCommit: 0, playing: config.playing, gesture: config.gesture, pose: pose(config.gesture, config.animationTime), version: 0, person: new Matrix4(), hand: new Vector3() }
  syncClock(clock, config)
  return clock
}

const q = new Quaternion(), euler = new Euler(), position = new Vector3(), unit = new Vector3(1, 1, 1)
/** Take in a new config from React: static inputs, and the time if it was changed from outside (restart, reset…). */
export function syncClock(clock: AnimationClock, config: SceneConfig) {
  const person = config.objects.person
  clock.person.compose(position.set(...person.position), q.setFromEuler(euler.set(...person.rotation)), unit)
  clock.gesture = config.gesture
  clock.playing = config.playing
  if (Math.abs(config.animationTime - clock.committed) > 1e-6) { clock.time = config.animationTime; clock.committed = config.animationTime }
  updatePose(clock)
}

/** Recompute the pose and the hand's world position (pose() allocates a few small arrays). Defaults: clock.gesture at clock.time. */
export function updatePose(clock: AnimationClock, gesture: Gesture = clock.gesture, time = clock.time) {
  clock.pose = pose(gesture, time)
  const r = clock.pose.reflection
  clock.hand.set(r[0], r[1], r[2]).applyMatrix4(clock.person)
  clock.version++
}
