import test from 'node:test'
import assert from 'node:assert/strict'
import { illustrative, intersectsWall } from './propagation'
import { makeScene, localToWorld, pose, gestures, type Gesture, type Vec3 } from './model'
import { Euler, Quaternion, Vector3 } from 'three'

test('through-wall: both radios share a side; subject across wall; only reflected segments cross', () => {
  const c = makeScene('through-wall')
  assert.ok(c.objects.tx.position[0] < 0 && c.objects.rx.position[0] < 0 && c.objects.person.position[0] > 0)
  const [direct, reflected] = illustrative.calculate(c).paths
  assert.equal(direct.wallCrossings, 0); assert.equal(reflected.wallCrossings, 2)
  assert.ok(reflected.lengthM > direct.lengthM)
  assert.equal(reflected.illustrativeLossDb, 12)
})
test('same-room paths stay clear and changed-room has a distinct layout', () => {
  assert.deepEqual(illustrative.calculate(makeScene('same-room')).paths.map(p => p.wallCrossings), [0, 0])
  const c = makeScene('changed-room')
  assert.notDeepEqual(c.objects, makeScene().objects)
  assert.deepEqual(illustrative.calculate(c).paths.map(p => p.wallCrossings), [0, 2])
})
test('wall intersection respects finite extent, height, thickness and rotation', () => {
  const w = makeScene().objects.wall
  assert.ok(intersectsWall([-1, 1, 0], [1, 1, 0], w))
  assert.ok(!intersectsWall([-1, 4, 0], [1, 4, 0], w))
  assert.ok(!intersectsWall([-1, 1, 5], [1, 1, 5], w))
  assert.ok(!intersectsWall([-1, 1, 0], [-1, 2, 0], w))
  assert.ok(intersectsWall([0, 1, 0], [0, 2, 0], w))
  w.rotation = [0, Math.PI / 2, 0]
  assert.ok(intersectsWall([2, 1, -1], [2, 1, 1], w))
  assert.ok(!intersectsWall([-1, 1, 2], [1, 1, 2], w))
})
test('paths follow moved and rotated radios, participant, and wall', () => {
  const c = makeScene(); c.objects.tx.position = [-5, 2, 1]; c.objects.person.position = [4, 0, 2]; c.objects.person.rotation = [0, 1, 0]
  const paths = illustrative.calculate(c).paths
  assert.deepEqual(paths[0].points[0], [-5, 2.25, 1])
  assert.deepEqual(paths[1].points[1], localToWorld(pose(c.gesture, c.animationTime).reflection, c.objects.person))
  c.objects.wall.position = [9, 1.55, 0]
  assert.deepEqual(illustrative.calculate(c).paths.map(p => p.wallCrossings), [0, 0])
})
test('hiding the wall preserves intersection calculations; removing it does not', () => {
  const c = makeScene(); const before = illustrative.calculate(c)
  c.wall.visible = false
  assert.deepEqual(illustrative.calculate(c), before)
  c.wall.enabled = false
  assert.equal(illustrative.calculate(c).paths[1].wallCrossings, 0)
})
test('all four gestures move joints and the scatter point; coordinates remain finite', () => {
  for (const gesture of ['clap', 'sweep', 'push-pull', 'circle'] as Gesture[]) {
    const c = makeScene(); c.gesture = gesture
    const before = illustrative.calculate(c).paths[1].points[1]
    c.animationTime = 0.7
    const after = illustrative.calculate(c).paths[1].points[1]
    assert.notDeepEqual(before, after, gesture)
    assert.ok(after.every(Number.isFinite))
    assert.notDeepEqual(pose(gesture, 0).right, pose(gesture, 0.7).right)
  }
})
test('delay is geometric light travel time and zero length stays finite', () => {
  const c = makeScene(); const path = illustrative.calculate(c).paths[0]
  assert.ok(Math.abs(path.delayNs - path.lengthM / 299792458 * 1e9) < 1e-8)
  c.objects.rx.position = [c.objects.tx.position[0], c.objects.tx.position[1] + 0.03, c.objects.tx.position[2]] as Vec3
  assert.ok(Number.isFinite(illustrative.calculate(c).paths[0].delayNs))
})
test('multi-piece wall: doorway lets paths through, the lintel and the L return block them', () => {
  const s = makeScene('changed-room')
  const w = s.objects.wall
  assert.equal(w.segments?.length, 4)
  const q = new Quaternion().setFromEuler(new Euler(...w.rotation))
  const at = (x: number, y: number, z: number) => new Vector3(x, y, z).applyQuaternion(q).add(new Vector3(...w.position)).toArray() as Vec3
  assert.ok(!intersectsWall(at(-1, -0.3, -2.1), at(1, -0.3, -2.1), w), 'through the doorway')
  assert.ok(intersectsWall(at(-1, 1.0, -2.1), at(1, 1.0, -2.1), w), 'through the lintel')
  assert.ok(intersectsWall(at(-1, 0, 1.0), at(1, 0, 1.0), w), 'through the main wall')
  assert.ok(intersectsWall(at(1.0, 0, -3.6), at(1.0, 0, -2.2), w), 'through the return wall')
  for (const gesture of Object.keys(gestures) as Gesture[]) for (let t = 0; t < 6; t += 0.5)
    assert.deepEqual(illustrative.calculate({ ...s, gesture, animationTime: t }).paths.map(p => p.wallCrossings), [0, 2], `${gesture} @ ${t}s`)
})
