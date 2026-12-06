import test from 'node:test'
import assert from 'node:assert/strict'
import { makeScene } from './model'
import { illustrative } from './propagation'
import { linkSummary, moveToNewSpace } from './roomTransfer'

test('room transfer moves every object, keeps source immutable, and holds a matched gesture pose', () => {
  const source = makeScene(); source.animationTime = 1.2; source.gesture = 'circle'
  const before = structuredClone(source), target = moveToNewSpace(source)
  assert.deepEqual(source, before)
  for (const id of ['tx', 'rx', 'person', 'wall'] as const) {
    assert.notDeepEqual(target.objects[id].position, source.objects[id].position)
    assert.equal(target.objects[id].id, source.objects[id].id)
    assert.equal(target.objects[id].role, source.objects[id].role)
  }
  assert.notDeepEqual(target.objects.wall.dimensions, source.objects.wall.dimensions)
  assert.equal(target.frequencyGHz, source.frequencyGHz)
  assert.equal(target.gesture, source.gesture)
  assert.equal(target.animationTime, source.animationTime)
  assert.equal(target.playing, false)
  assert.notEqual(illustrative.calculate(target).paths[0].lengthM, illustrative.calculate(source).paths[0].lengthM)
})
test('comparison excludes field probe links and does not manufacture metrics for empty paths', () => {
  const result = illustrative.calculate(makeScene())
  result.paths.push({ ...result.paths[0], id: 'probe', targetId: 'probe-1', delayNs: 0, gainDb: 100 })
  const summary = linkSummary(result)
  assert.equal(summary.pathCount, 2)
  assert.ok(summary.earliestDelayNs! > 0)
  assert.equal(summary.strongestGainDb, null)
  assert.deepEqual(linkSummary({ backend: 'Sionna RT', paths: [] }), { pathCount: 0, earliestDelayNs: null, strongestGainDb: null })
})
