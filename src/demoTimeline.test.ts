import test from 'node:test'
import assert from 'node:assert/strict'
import { createDirector, easings, sample, sampleVec3, type Track } from './demo/timeline'
import { csiStrip, pathsConverge, raiseHand, roomShift } from './demo/sequences'
import { defaultShot } from './demo/shots'
import { channel, endpoints, signalPaths } from './demo/signal'
import { demoState } from './demo/store'
import { makeScene, pose, type SceneConfig, type Vec3 } from './model'
import { illustrative, intersectsWall } from './propagation'

const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b}`)
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const wide = { aspect: 16 / 9 }

test('easings start at 0, end at 1 and never run backwards', () => {
  for (const [name, ease] of Object.entries(easings)) {
    close(ease(0), 0); close(ease(1), 1)
    let last = 0
    for (let i = 1; i <= 100; i++) { const v = ease(i / 100); assert.ok(v >= last - 1e-12, `${name} at ${i / 100}`); last = v }
  }
  close(easings.smooth(0.5), 0.5); close(easings.inOut(0.5), 0.5); close(easings.sine(0.5), 0.5)
})

test('tracks interpolate between keys, hold outside them and can cut', () => {
  const track: Track<number> = [{ at: 1, value: 10 }, { at: 3, value: 20, ease: 'linear' }, { at: 3, value: 50 }, { at: 5, value: 0, ease: 'smooth' }]
  assert.equal(sample(track, -1), 10); assert.equal(sample(track, 1), 10)
  close(sample(track, 2), 15)
  assert.equal(sample(track, 3), 50)
  close(sample(track, 4), 25)
  assert.equal(sample(track, 5), 0); assert.equal(sample(track, 99), 0)
  const path: Track<Vec3> = [{ at: 0, value: [0, 0, 0] }, { at: 2, value: [4, 0, 0], ease: 'linear', via: [2, 4, 0] }]
  assert.deepEqual(sampleVec3(path, 1), [2, 2, 0])
})

test('raise-hand: opening view, hand up, disturbance spreading to the receiver, then close on it with the callout', () => {
  const s = raiseHand(wide), rx = makeScene('through-wall').objects.rx.position
  const first = s.evaluate(0)
  assert.deepEqual(first.camera, defaultShot(16 / 9)); assert.deepEqual(first.pose, { gesture: 'raise-hand', time: 0 })
  assert.equal(first.disturbance, 0); assert.equal(first.callout, null); assert.equal(s.tag, 'Concept animation')
  assert.ok(pose('raise-hand', s.evaluate(0.9).pose!.time).right[2][1] < 1)
  assert.ok(pose('raise-hand', s.evaluate(2.4).pose!.time).right[2][1] > 2.1)
  assert.equal(s.evaluate(1.6).disturbanceFront, 0); assert.ok(s.evaluate(3.6).disturbance > 0.99)
  const hand = endpoints(makeScene().objects, 'raise-hand', 1.4).hand, antenna = endpoints(makeScene().objects, 'raise-hand', 0).rx
  close(s.evaluate(4.6).disturbanceFront, dist(hand, antenna), 1e-9)
  const last = s.evaluate(s.duration)
  assert.deepEqual(last.callout, { text: 'Person raised hand', anchor: 'rx', opacity: 1 })
  assert.ok(last.rxPulse > 0.3 && last.disturbance > 0)
  close(last.camera!.target[0], rx[0]); close(last.camera!.target[2], rx[2])
  assert.ok(dist(last.camera!.position, rx) < dist(first.camera!.position, rx) / 2 && last.camera!.fov! < first.camera!.fov!)
  const later = s.evaluate(s.duration + 2)
  assert.deepEqual(later.camera, last.camera); assert.equal(later.clock, last.clock + 2)
})

test('the camera never enters the wall, and the close shot sees the receiver over it', () => {
  const { wall, rx } = makeScene('through-wall').objects
  for (const build of [raiseHand, pathsConverge, csiStrip]) for (const aspect of [16 / 9, 4 / 3, 390 / 844]) {
    const s = build({ aspect })
    for (let t = 0; t <= s.duration; t += 1 / 60) {
      const p = s.evaluate(t).camera!.position
      assert.ok(![0, 1, 2].every(i => Math.abs(p[i] - wall.position[i]) < wall.dimensions[i] / 2 + 0.5), `${s.name} at ${t.toFixed(2)}`)
    }
  }
  const s = raiseHand(wide)
  for (let t = 5.6; t <= s.duration; t += 0.25) for (const y of [0.05, rx.position[1], rx.position[1] + 0.6]) assert.ok(!intersectsWall(s.evaluate(t).camera!.position, [rx.position[0], y, rx.position[2]], wall))
})

test('raise-hand and wave keep the layouts\' path rules and constant arm lengths', () => {
  for (const gesture of ['raise-hand', 'wave'] as const) for (let time = 0; time <= 4.6; time += 0.1) {
    for (const [preset, crossings] of [['through-wall', [0, 2]], ['changed-room', [0, 2]], ['same-room', [0, 0]]] as const) {
      const c = makeScene(preset); c.gesture = gesture; c.animationTime = time
      assert.deepEqual(illustrative.calculate(c).paths.map(p => p.wallCrossings), crossings, `${gesture} ${preset} at ${time.toFixed(1)}`)
    }
    for (const arm of [pose(gesture, time).left, pose(gesture, time).right]) { close(dist(arm[0], arm[1]), 0.34); close(dist(arm[1], arm[2]), 0.35) }
  }
  assert.notDeepEqual(pose('wave', 1.77).right[2], pose('wave', 1.6).right[2])
})

test('paths-converge lights the four paths in turn, then all together', () => {
  const s = pathsConverge(wide), lit = (t: number) => s.evaluate(t).beams.filter(b => b.pulse !== null).map(b => b.kind)
  assert.deepEqual(lit(0.5), []); assert.deepEqual(lit(1.5), ['direct']); assert.deepEqual(lit(2.6), ['wall'])
  assert.deepEqual(lit(3.7), ['floor']); assert.deepEqual(lit(4.8), ['hand']); assert.deepEqual(lit(6.4), ['direct', 'wall', 'floor', 'hand'])
  assert.equal(s.evaluate(2.6).beams.find(b => b.kind === 'wall')?.label, 'Off the wall')
  const objects = makeScene().objects, e = endpoints(objects, 'raise-hand', 0), paths = signalPaths(objects, e.tx, e.rx, e.hand)
  assert.ok(paths.every(p => p.amplitude > 0) && paths.slice(1).every(p => p.length > paths[0].length))
})

test('the strip is computed: still person → steady signal, a wave changes it, another room changes it', () => {
  const at = (s: ReturnType<typeof csiStrip>, t: number) => {
    const f = s.evaluate(t), o = f.layout!.objects, e = endpoints(o, f.pose!.gesture, f.pose!.time)
    return Array.from(channel(signalPaths(o, e.tx, e.rx, e.hand)))
  }
  const s = csiStrip(wide)
  assert.deepEqual(at(s, 1), at(s, 4)); assert.notDeepEqual(at(s, 4), at(s, 5.6))
  const r = roomShift(wide)
  assert.equal(r.evaluate(4).layout!.preset, 'through-wall'); assert.equal(r.evaluate(6.2).layout!.preset, 'changed-room')
  assert.deepEqual(r.evaluate(6.2).layout!.objects, makeScene('changed-room').objects)
  const mid = r.evaluate(5.1).layout!.objects.rx.position, a = makeScene().objects.rx.position, b = makeScene('changed-room').objects.rx.position
  assert.ok(dist(mid, a) > 0.5 && dist(mid, b) > 0.5)
  assert.notDeepEqual(at(r, 2), at(r, 7.9)) // the same moment of the same wave, in two rooms
  // The wall glides as one piece and turns into the other room's L-shaped wall with a doorway (no jump at either end).
  const wallAt = (t: number) => r.evaluate(t).layout!.objects.wall, target = makeScene('changed-room').objects.wall
  assert.equal(wallAt(4).segments, undefined); assert.equal(wallAt(5.1).segments?.length, target.segments?.length)
  const late = wallAt(6.099).segments!
  late.forEach((s, i) => assert.ok(dist(s.position, target.segments![i].position) < 0.01 && dist(s.dimensions, target.segments![i].dimensions) < 0.01))
})

function fakeFrames() {
  let now = 0, next = 1
  const pending = new Map<number, (t: number) => void>()
  return {
    now: () => now,
    requestFrame: (cb: (t: number) => void) => { pending.set(next, cb); return next++ },
    cancelFrame: (id: number) => { pending.delete(id) },
    run(ms: number) { now += ms; const cbs = [...pending.values()]; pending.clear(); cbs.forEach(cb => cb(now)) },
    get waiting() { return pending.size },
  }
}

test('director: plays, moves objects in the scene, replays cleanly and puts the user\'s scene back', () => {
  const frames = fakeFrames(), advance = () => {}
  let config: SceneConfig = { ...makeScene('same-room'), gesture: 'circle' }
  const user = config
  demoState.advance = advance
  demoState.scene = { config, setConfig: next => { config = typeof next === 'function' ? next(config) : next; demoState.scene!.config = config } }
  const director = createDirector({ sequences: { 'raise-hand': raiseHand, 'room-shift': roomShift }, aspect: () => 16 / 9, ...frames })
  assert.throws(() => director.play('nope'))
  director.play('raise-hand')
  assert.equal(demoState.active, true); assert.equal(demoState.uiHidden, true); assert.equal(demoState.tag, 'Concept animation')
  assert.deepEqual(config.objects, makeScene('through-wall').objects); assert.equal(config.gesture, 'circle')
  frames.run(6500)
  close(director.time(), 6.5); close(demoState.clock, 6.5)
  const shown = demoState.callout
  assert.ok(shown && shown.opacity > 0.5)
  frames.run(500)
  assert.equal(demoState.callout, shown, 'the same callout object is updated in place')
  director.play('room-shift') // a replay keeps the user's own scene to come back to
  assert.equal(director.time(), 0); assert.equal(demoState.callout, null); assert.equal(demoState.tag, null); assert.equal(demoState.advance, advance)
  director.seek(6.5)
  assert.deepEqual(config.objects, makeScene('changed-room').objects)
  director.stop()
  assert.equal(frames.waiting, 0); assert.equal(config, user)
  assert.equal(demoState.active, false); assert.equal(demoState.camera, null); assert.equal(demoState.pose, null); assert.equal(demoState.advance, advance)
  demoState.advance = null; demoState.scene = null
})

test('director: in capture mode time moves only when stepped, and the same t gives the same frame', () => {
  const frames = fakeFrames()
  const director = createDirector({ sequences: { 'raise-hand': raiseHand }, capture: true, tags: false, aspect: () => 16 / 9, ...frames })
  director.play('raise-hand')
  assert.equal(frames.waiting, 0); assert.equal(demoState.tag, null)
  frames.run(3000)
  assert.equal(director.time(), 0)
  for (let i = 0; i < 90; i++) director.step(1 / 60)
  close(director.time(), 1.5)
  director.seek(1.5)
  const once = structuredClone(demoState.camera)
  director.seek(4); director.seek(1.5)
  assert.deepEqual(demoState.camera, once)
  director.stop()
})

test('results-compare: cues in narration order, numbers from benchmark.json', async () => {
  const { resultsCompare } = await import('./demo/sequences')
  const { readFileSync } = await import('node:fs')
  const s = resultsCompare(wide), kinds = (t: number) => s.evaluate(t).stage.map(i => `${i.kind}${i.run ? `:${i.run}:${i.i}` : ''}`)
  assert.deepEqual(kinds(0.5), ['rc-axes', 'rc-bar:scratch:0'])
  assert.ok(kinds(4.8).includes('rc-baseline') && !kinds(4.8).some(k => k.startsWith('rc-bar:pretrained')))
  assert.ok(kinds(9).filter(k => k.startsWith('rc-bar:pretrained')).length === 4 && !kinds(9).includes('rc-breathing'))
  assert.ok(kinds(16).includes('rc-breathing') && kinds(16).includes('rc-scale') && s.tag === null)
  const runs = JSON.parse(readFileSync('public/results/benchmark.json', 'utf8')).runs
  const acc = (run: string, id: string) => runs[run].splits.find((x: { id: string }) => x.id === id).accuracy * 100
  const change = (id: string) => (acc('pretrained', id) - acc('scratch', id)).toFixed(1)
  assert.deepEqual(['test', 'test_cross_user', 'test_cross_env', 'test_cross_device'].map(change), ['-0.3', '4.1', '-2.1', '1.5'])
  const breathing = (run: string) => Math.round(runs[run].splits.find((x: { id: string }) => x.id === 'test_cross_user').activities.find((a: { id: string }) => a.id === 'seated-breathing').recall * 100)
  assert.deepEqual([breathing('scratch'), breathing('pretrained')], [25, 44])
  assert.equal(Math.round(runs.pretrained.pretraining.windows / 1000), 21)
})

test('playback speed scales time and duration (?speed=)', async () => {
  const { resultsCompare } = await import('./demo/sequences')
  const fast = createDirector({ sequences: { 'results-compare': resultsCompare }, capture: true, tags: false, aspect: () => 16 / 9, rate: 2, ...fakeFrames() })
  assert.equal(fast.duration('results-compare'), 8)
  fast.play('results-compare'); fast.step(1)
  assert.equal(fast.time(), 2)
  fast.stop()
  const clamped = createDirector({ sequences: { 'results-compare': resultsCompare }, capture: true, aspect: () => 16 / 9, rate: 100, ...fakeFrames() })
  assert.equal(clamped.duration('results-compare'), 2)
})
