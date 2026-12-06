import test from 'node:test'
import assert from 'node:assert/strict'
import { makeScene } from './model'
import { defaultRTSettings, parseRTResult, solverRequest } from './sionna'

test('RT request excludes animation and visibility but tracks physical geometry and settings', () => {
  const c = makeScene(), before = solverRequest(c, defaultRTSettings)
  const key = JSON.stringify(before)
  c.animationTime = 8; c.playing = false; c.gesture = 'circle'; c.wall.visible = false; c.objects.person.position = [1, 0, 0]
  assert.equal(JSON.stringify(solverRequest(c, defaultRTSettings)), key)
  c.objects.tx.position = [-5, 2, 0]
  assert.notEqual(JSON.stringify(solverRequest(c, defaultRTSettings)), key)
  assert.notDeepEqual(solverRequest(c, { ...defaultRTSettings, refraction: false }), solverRequest(c, defaultRTSettings))
})
test('RT parser accepts empty physical results and rejects decorative or malformed results', () => {
  assert.equal(parseRTResult({ backend: 'Sionna RT', paths: [] }).paths.length, 0)
  assert.throws(() => parseRTResult({ backend: 'Illustrative propagation', paths: [] }))
  assert.throws(() => parseRTResult({ backend: 'Sionna RT', paths: [{ id: 'bad', points: [[NaN, 0, 0]] }] }))
})
