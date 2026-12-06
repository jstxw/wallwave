// The scripted sequences, each a short list of beats (see kit.ts). Times are in seconds.
import type { Vec3 } from '../model'
import { callout, caption, defineSequence, dim, disturb, gesture, move, pathPulse, preset, push, receiverPulse, shot, stage, strip } from './kit'
import { orbit } from './shots'

/** The person raises a hand; the disturbance spreads through the wall; the receiver "reads" it. */
export const raiseHand = defineSequence({
  name: 'raise-hand', duration: 9, tag: 'concept',
  beats: [
    shot('wide', 0), shot('room', 0, 3.3),
    gesture('raise-hand', 1, 2.4),
    disturb(1.6, 9, { arrive: 4.6, release: 3.1 }),
    shot('receiver', 3.3, 5.9), push(5.9, 9, 0.035, 2),
    receiverPulse(4.4, 9),
    callout('Person raised hand', 'rx', 5.6),
  ],
})

/** The signal arrives along several paths, one after another, then all at once at the receiver. */
export const pathsConverge = defineSequence({
  name: 'paths-converge', duration: 8.5,
  beats: [
    shot('wide', 0), shot('room', 0, 8.5),
    pathPulse('direct', 1, 2), pathPulse('wall', 2.1, 3.1), pathPulse('floor', 3.2, 4.2), pathPulse('hand', 4.3, 5.3),
    pathPulse('all', 5.8, 7),
    receiverPulse(6.6, 8.5, { attack: 0.8, settle: 0.7 }),
  ],
})

/** What the receiver measures: strength on each subcarrier over time, computed from the scene; a wave ripples it. */
export const csiStrip = defineSequence({
  name: 'csi-strip', duration: 9.5,
  beats: [
    shot('room', 0), shot('over-person', 0.8, 3.2),
    strip('rx', 2.6),
    gesture('wave', 4.4, 7.6),
  ],
})

/** The same wave in two rooms gives two different signals. */
export const roomShift = defineSequence({
  name: 'room-shift', duration: 12.5,
  beats: [
    shot('overview', 0), push(0, 12.5, 0.06),
    strip('rx', 0.2, 9.9),
    gesture('wave', 0.6, 3.8),
    preset('changed-room', 4.1, 6.1),
    gesture('wave', 6.5, 9.7),
    dim(9.8, undefined, 0.55),
    stage('compare', 9.9, 10.6, { windows: [{ end: 3.9, label: 'Through a wall' }, { end: 9.8, label: 'Other room' }] }),
    caption('Same gesture, different room', 10.3),
  ],
})

// ---------- Diagrams over a faded room (no tag) ----------

const ACTIVITIES = ['Walking', 'Running', 'Jumping', 'Waving', 'Sitting']

/** Pretraining by masking: hide half the window in spans of 25 steps, learn to rebuild it, then swap in a 5-class head. */
export const mae = defineSequence({
  name: 'mae', duration: 10, room: false,
  beats: [
    dim(0, undefined, 0.94),
    stage('matrix', 0.2, 1.1, { box: { x: 150, y: 300, w: 820, h: 380 } }),
    stage('mask', 1.4, 2.8, { box: { x: 150, y: 300, w: 820, h: 380 } }, 4.5),
    stage('badge', 1.8, 2.3, { text: 'No labels', x: 560, y: 230 }, 6.2),
    caption('Hide half of it, in spans of 25 steps', 1.3, 3.5),
    stage('arrow', 3, 3.4, { from: [1000, 490], to: [1100, 490] }),
    stage('box', 3.1, 3.6, { x: 1110, y: 410, w: 240, h: 160, text: 'Encoder' }),
    stage('arrow', 3.6, 3.9, { from: [1360, 490], to: [1440, 490] }),
    stage('box', 3.7, 4.2, { x: 1450, y: 430, w: 320, h: 120, text: 'Rebuild', from: [0, 30] }, 6.2),
    caption('Learn to fill it back in', 3.7, 5.9),
    stage('rebuild', 4.5, 5.7, { box: { x: 150, y: 300, w: 820, h: 380 } }),
    stage('box', 6.3, 6.9, { x: 1450, y: 330, w: 320, h: 330, text: 'Activity', lines: ACTIVITIES, from: [0, 60], accent: true }),
    caption('Then swap the head and fine-tune on 5 activities', 6.2),
  ],
})

/** One window as 500 time-step tokens, or as 120 patches. */
export const tokensVsPatches = defineSequence({
  name: 'tokens-vs-patches', duration: 8.5, room: false,
  beats: [
    dim(0, undefined, 0.94),
    stage('matrix', 0.2, 1.3, { box: { x: 440, y: 220, w: 1040, h: 480 } }),
    stage('columns', 1.6, 3.2, { box: { x: 440, y: 220, w: 1040, h: 480 }, cols: 500 }, 4.4),
    stage('counter', 1.6, 3.2, { from: 0, to: 500, label: 'tokens, one per time step', x: 960, y: 880 }, 4.4),
    stage('patches', 4.2, 5.6, { box: { x: 440, y: 220, w: 1040, h: 480 }, cols: 20, rows: 6 }),
    stage('counter', 4.4, 6, { from: 500, to: 120, label: 'tokens, one per patch', x: 960, y: 880 }),
  ],
})

/** The real result (public/results/benchmark.json): seen conditions, then new people, rooms and devices. */
export const results = defineSequence({
  name: 'results', duration: 8.5, room: false,
  beats: [dim(0, undefined, 0.94), stage('results', 0.3, 7, { box: { x: 520, y: 250, w: 900, h: 520 }, ease: 'linear' })],
})

/** How the model reads a window: each time step is a token → 4 encoder blocks with attention → average → 5 activities. */
export const transformer = defineSequence({
  name: 'transformer', duration: 10, room: false,
  beats: [
    dim(0, undefined, 0.94),
    stage('matrix', 0.2, 1, { box: { x: 360, y: 70, w: 800, h: 240 } }, 2.8),
    stage('columns', 1, 1.8, { box: { x: 360, y: 70, w: 800, h: 240 }, cols: 500 }, 2.8),
    stage('tokens', 1.8, 3, { n: 16, x: 460, y: 430, label: 'each time step is a token' }, 6.9),
    ...[0, 1, 2, 3].map(i => stage('box', 2.9 + i * 0.25, 3.3 + i * 0.25, { x: 360, y: 530 + i * 66, w: 800, h: 52, text: `Encoder block ${i + 1}`, from: [0, 16] })),
    stage('arcs', 4.2, 5.8, { n: 16, x: 460, y: 410 }, 7),
    stage('pool', 6.9, 7.7, { n: 16, x: 460, y: 430, to: [1380, 430] }, 8.2),
    stage('box', 7.5, 7.9, { x: 1290, y: 380, w: 180, h: 100, text: 'Average' }),
    stage('bars', 8, 9.4, { box: { x: 1400, y: 540, w: 300, h: 260 }, labels: ACTIVITIES, values: [0.14, 0.07, 0.1, 0.82, 0.05], highlight: 3 }),
  ],
})

// ---------- More room sequences ----------

/** A close look at a wave, then what it does to the signal at the receiver. */
export const wave = defineSequence({
  name: 'wave', duration: 10,
  beats: [
    shot('person', 0), gesture('wave', 0.6, 3.8), disturb(0.6, 10, { arrive: 3.8, settle: 0.25 }),
    shot('over-person', 4, 6), strip('rx', 5.6), gesture('wave', 6.4, 9.6),
  ],
})

/** Concept: recognised in one room; in a new room it struggles until 5 examples from that room arrive. */
export const adapt = defineSequence({
  name: 'adapt', duration: 12, tag: 'concept',
  beats: [
    shot('room', 0), push(0, 12, 0.05),
    gesture('wave', 0.4, 3.6), callout('Waving', 'rx', 1.6, 3.9),
    stage('meter', 0.6, 1.6, { x: 1460, y: 150, w: 380, from: 0, to: 0.85, label: 'Accuracy' }, 4.6),
    preset('changed-room', 4, 6),
    stage('meter', 4.6, 5.8, { x: 1460, y: 150, w: 380, from: 0.85, to: 0.34, label: 'Accuracy' }, 8.6),
    gesture('wave', 6.2, 9.4), callout('Not sure', 'rx', 6.7, 8.4),
    caption('5 examples from the new room', 7.4, 10.2),
    stage('tokens', 7.6, 8.4, { n: 5, x: 880, y: 930, size: 28, gap: 12 }, 10.2),
    stage('meter', 8.6, 10.4, { x: 1460, y: 150, w: 380, from: 0.34, to: 0.8, label: 'Accuracy' }),
    gesture('wave', 9.6, 12), callout('Waving', 'rx', 10.2),
  ],
})

const around = (azimuth: number, elevation: number, distance = 16, fov = 40) => {
  const target: Vec3 = [-0.3, 0.8, 0.2], o = orbit(distance, azimuth, elevation)
  return { position: [target[0] + o[0], target[1] + o[1], target[2] + o[2]] as Vec3, target, fov }
}
/** A tour: the camera goes round, the layouts switch, and the transmitter is moved while the waves follow it. */
export const tour = defineSequence({
  name: 'tour', duration: 12,
  beats: [
    shot(around(40, 28), 0), shot(around(-15, 32), 0, 4), preset('same-room', 2.6, 4.2),
    shot(around(-70, 36), 4, 8), preset('changed-room', 5.6, 7.2),
    move('tx', [-1.6, 2.1, 3.6], 8.4, 10.2), shot(around(15, 30, 15), 8, 12),
  ],
})

/** Radios stay put while the person walks behind the wall, then another room, then what comes next. */
export const roadmap = defineSequence({
  name: 'roadmap', duration: 12,
  beats: [
    shot('room', 0), push(0, 8, 0.06),
    move('person', [2.6, 0, -2.3], 0.6, 2.6), move('person', [3.3, 0, 1.8], 2.8, 4.8), move('person', [2.5, 0, 0.5], 5, 6.4),
    preset('changed-room', 6.6, 8),
    dim(8.3, undefined, 0.94),
    stage('steps', 8.6, 10.8, { x: 360, y: 560, w: 1200, steps: ['Pretraining', 'Gestures', 'Held-out room', 'Adaptation', 'Deployment'] }),
  ],
})
