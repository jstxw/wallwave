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

/**
 * Trained on labels only vs pretrained, from public/results/benchmark.json (runs.scratch / runs.pretrained), cued to
 * the narration: the four conditions, the "always guessing walking" line, the pretrained bars beside them, seated
 * breathing with new people, and how much data the pretraining used. Real data: no tag.
 */
const CONDITIONS = ['Familiar rooms', 'New people', 'New rooms', 'New devices']
const scratchBar = (i: number, t0: number, t1: number) => stage('rc-bar', t0, t1, { run: 'scratch', i, labels: CONDITIONS, slide: [5.2, 5.8] })
const pretrainedBar = (i: number, t0: number) => stage('rc-bar', t0, t0 + 1, { run: 'pretrained', i })
// Snappy by default (16 s). For narration pacing, slow it down: ?speed=0.35 (≈46 s).
export const resultsCompare = defineSequence({
  name: 'results-compare', duration: 16, room: false,
  beats: [
    dim(0), stage('rc-axes', 0.1, 0.6),
    scratchBar(0, 0.4, 1.4), scratchBar(1, 1.0, 2.0), scratchBar(2, 1.6, 2.6), scratchBar(3, 2.2, 3.2),
    stage('rc-baseline', 3.4, 4.6),
    stage('rc-legend', 5.2, 5.6),
    pretrainedBar(0, 5.8), pretrainedBar(1, 6.4), pretrainedBar(3, 7.0), pretrainedBar(2, 7.6),
    stage('rc-breathing', 9.2, 10.4),
    // The published study's size is not in benchmark.json (its notes say "millions"); it comes from the narration.
    stage('rc-scale', 11.4, 12.6, { study: 1.3e6, studyLabel: '1.3 million' }),
  ],
})

/**
 * The planned system, as one diagram: Wi-Fi hardware → signal processing → foundation model → real-time gesture
 * recognition, with a recalibration loop back into the model when accuracy drops in a new room. A plan: no tag.
 */
const SYS = { y: 380, w: 320, h: 170, xs: [155, 585, 1015, 1445] }
const sysBox = (i: number, t0: number, text: string, lines: string[], accent = false) =>
  stage('box', t0, t0 + 0.5, { x: SYS.xs[i], y: SYS.y, w: SYS.w, h: SYS.h, text, lines, accent })
const sysArrow = (i: number, t0: number) =>
  stage('arrow', t0, t0 + 0.3, { from: [SYS.xs[i] + SYS.w + 10, SYS.y + SYS.h / 2], to: [SYS.xs[i + 1] - 10, SYS.y + SYS.h / 2] })
const mid = (i: number) => SYS.xs[i] + SYS.w / 2
export const system = defineSequence({
  name: 'system', duration: 9, room: false,
  beats: [
    dim(0), // opaque: usable as a slide
    sysBox(0, 0.2, 'Wi-Fi hardware', ['Router and CSI receiver,', 'through a wall']),
    sysArrow(0, 0.8),
    sysBox(1, 1.0, 'Signal processing', ['Clean, align and', 'window the signal']),
    sysArrow(1, 1.6),
    sysBox(2, 1.8, 'Foundation model', ['Pretrained on', 'unlabeled Wi-Fi'], true),
    sysArrow(2, 2.4),
    sysBox(3, 2.6, 'Gesture recognition', ['Real time,', 'four gestures']),
    stage('loop', 3.8, 5, { points: [[mid(3), SYS.y + SYS.h + 10], [mid(3), 700], [mid(2), 700], [mid(2), SYS.y + SYS.h + 12]] }),
    stage('badge', 4.6, 5, { text: 'Recalibrate with a few examples', x: (mid(2) + mid(3)) / 2, y: 756 }), // under the loop line
    caption('When accuracy drops in a new room, a few examples update the model', 4.4),
  ],
})

/**
 * Info slide for the two ML experiments: what MAE pretraining does (hide half of each clip, fill it back in, no
 * labels), then both runs as 30-epoch budgets: from scratch (all with labels) vs 10 epochs of MAE + 20 with labels.
 * A diagram: no tag.
 */
const MAE_IN = { x: 180, y: 250, w: 500, h: 220 }, MAE_OUT = { x: 1240, y: 250, w: 500, h: 220 }
const BUDGET = { lx: 180, x: 560, w: 1180, h: 64, total: 30, ease: 'linear' }
const WITH_LABELS = 'With labels: learn the 5 activities'
export const experiments = defineSequence({
  name: 'experiments', duration: 12.5, room: false,
  beats: [
    dim(0), // opaque: usable as a slide
    stage('heading', 0.2, 0.7, { x: 180, y: 150, text: 'MAE pretraining (masked autoencoder)', lines: ['Hide half of each 5-second clip and train the model to fill it back in. It needs no labels.'] }),
    stage('matrix', 0.6, 1.4, { box: MAE_IN, label: 'Half hidden' }),
    stage('mask', 1.6, 2.6, { box: MAE_IN }),
    stage('arrow', 2.7, 3.0, { from: [MAE_IN.x + MAE_IN.w + 20, 360], to: [770, 360] }),
    stage('box', 2.8, 3.3, { x: 780, y: 306, w: 360, h: 108, text: 'Time-step Transformer', lines: ['same model in both experiments'] }),
    stage('arrow', 3.3, 3.6, { from: [1160, 360], to: [MAE_OUT.x - 10, 360] }),
    stage('matrix', 3.5, 4.3, { box: MAE_OUT, label: 'Filled back in' }),
    stage('mask', 3.5, 4.3, { box: MAE_OUT, fill: [4.6, 5.8] }), // hidden spans, then filled in by the same item
    stage('heading', 6.1, 6.6, { x: 180, y: 615, text: 'Two experiments' }),
    stage('epochs', 6.5, 7.9, { ...BUDGET, y: 660, label: 'Trained from scratch', chip: 'scratch', segments: [{ to: 30, text: WITH_LABELS }] }),
    stage('ticks', 6.5, 7.0, { x: BUDGET.x, y: 850, w: BUDGET.w, total: 30, step: 10, unit: 'epochs' }),
    stage('epochs', 8.1, 9.9, { ...BUDGET, y: 760, label: 'Pretrained with MAE', chip: 'pre', segments: [{ to: 10, text: 'No labels: fill in the gaps', mae: true }, { to: 30, text: WITH_LABELS }] }),
    caption('Same model, same labelled data, same 30 epochs', 10.2),
  ],
})

/**
 * Info slide for the benchmark: CSI-Bench's four test sets (the three new conditions are our question), the five
 * activities we scoped to, the tools and why, and the move to Widar3.0 for gestures. A diagram: no tag.
 */
const SPLIT_W = 375, SPLIT_STEP = 395, colX = (i: number) => 180 + i * SPLIT_STEP
const TOOLS: [string, string][] = [
  ['PyTorch', "CSI-Bench's training pipeline"], ['Kaggle', 'free GPUs, dataset already hosted'],
  ['Weights & Biases', 'tracks every run'], ['GitHub', 'all our code'],
]
export const benchmark = defineSequence({
  name: 'benchmark', duration: 12, room: false,
  beats: [
    dim(0), // opaque: usable as a slide
    stage('heading', 0.2, 0.7, { x: 180, y: 140, text: 'CSI-Bench: our benchmark', lines: ['Real recorded Wi-Fi, with labels and separate tests for new conditions'] }),
    ...CONDITIONS.map((text, i) => stage('box', 0.8 + i * 0.4, 1.25 + i * 0.4, { x: colX(i), y: 230, w: SPLIT_W, h: 88, text, accent: i > 0 })),
    // A bracket under the three new conditions, with the badge beneath its middle.
    stage('loop', 2.5, 3.0, { head: false, points: [[colX(1) + SPLIT_W / 2, 330], [colX(1) + SPLIT_W / 2, 352], [colX(3) + SPLIT_W / 2, 352], [colX(3) + SPLIT_W / 2, 330]] }),
    stage('badge', 2.8, 3.2, { text: 'our question', x: colX(2) + SPLIT_W / 2, y: 396 }),
    stage('heading', 3.4, 3.8, { x: 180, y: 499, text: 'Scoped to 5 activities', size: 'small' }),
    stage('pills', 3.6, 5.0, { x: 520, y: 490, items: ['Walking', 'Running', 'Jumping', 'Waving', 'Seated breathing'], ease: 'linear' }),
    stage('heading', 5.6, 6.0, { x: 180, y: 600, text: 'Tools, and why', size: 'small' }),
    ...TOOLS.map(([text, why], i) => stage('box', 5.8 + i * 0.4, 6.25 + i * 0.4, { x: colX(i), y: 630, w: SPLIT_W, h: 110, text, lines: [why] })),
    stage('box', 8.0, 8.5, { x: 180, y: 810, w: 700, h: 110, text: 'MVP: CSI-Bench', lines: ['5 activities, no gesture task'] }),
    stage('arrow', 8.5, 8.8, { from: [900, 865], to: [1020, 865] }),
    stage('box', 8.7, 9.2, { x: 1040, y: 810, w: 700, h: 110, text: 'Full project: Widar3.0', lines: ['hand gestures, plus our own recordings'], accent: true }),
  ],
})

/**
 * Info slide for the 8-month plan: data collection runs the whole time, alongside four 2-month phases, and the team.
 * A plan: no tag.
 */
const MONTHS = { x: 180, w: 1560 }, phaseX = (i: number) => MONTHS.x + i * MONTHS.w / 4 + 4, PHASE_W = MONTHS.w / 4 - 8
const PHASES: [string, string[]][] = [
  ['Months 1–2', ['Capture rig and', 'labelling tool']],
  ['Months 3–4', ['Pretraining experiments,', 'one lever at a time']],
  ['Months 5–6', ['Four gestures, through', 'walls, in new rooms']],
  ['Months 7–8', ['Real-time system and setup', 'app, tested against', 'background activity']],
]
const ROLES: [string, string][] = [
  ['ML researcher', 'pretraining and adaptation'], ['Data and hardware engineer', 'capture and labels'],
  ['Full-stack engineer', 'app and simulator'], ['TPMs (us)', 'evaluation and coordination'],
]
export const eightMonths = defineSequence({
  name: 'eight-months', duration: 11.5, room: false,
  beats: [
    dim(0), // opaque: usable as a slide
    stage('heading', 0.2, 0.7, { x: 180, y: 140, text: '8 months' }),
    stage('ticks', 0.6, 1.1, { x: MONTHS.x, y: 215, w: MONTHS.w, total: 8, step: 1, cells: true, prefix: 'Month ' }),
    stage('epochs', 1.0, 2.8, { x: MONTHS.x, y: 280, w: MONTHS.w, h: 64, total: 8, ease: 'linear', segments: [{ to: 8, text: 'Data collection, all 8 months: more rooms, devices and people', mae: true }] }),
    ...PHASES.map(([text, lines], i) => stage('box', 3.0 + i * 0.7, 3.5 + i * 0.7, { x: phaseX(i), y: 376, w: PHASE_W, h: 156, text, lines })),
    stage('heading', 6.3, 6.8, { x: 180, y: 652, text: 'The team', size: 'small' }),
    ...ROLES.map(([text, role], i) => stage('box', 6.6 + i * 0.4, 7.05 + i * 0.4, { x: phaseX(i), y: 682, w: PHASE_W, h: 110, text, lines: [role], accent: i === 3 })),
  ],
})

/** The real project's data pipeline: five layers, from the radios to storage. A plan: no tag. */
const LAYER_X = (i: number) => 180 + i * 320
const LAYERS: [string, string[]][] = [
  ['Sensing', ['router sends,', 'Wi-Fi card receives']], ['Hardware access', ['driver and CSI tool']],
  ['Recording', ['Python logs person,', 'room and gesture']], ['Processing', ['clean, rescale,', 'cut into clips']],
  ['Storage', ['HDF5 signals,', 'Parquet labels']],
]
export const pipeline = defineSequence({
  name: 'pipeline', duration: 9, room: false,
  beats: [
    dim(0), // opaque: usable as a slide
    stage('heading', 0.2, 0.7, { x: 180, y: 445, text: "How we'll collect our own data" }),
    ...LAYERS.map(([text, lines], i) => stage('box', 0.8 + i * 0.6, 1.3 + i * 0.6, { x: LAYER_X(i), y: 500, w: 280, h: 140, text, lines })),
    ...[0, 1, 2, 3].map(i => stage('arrow', 1.3 + i * 0.6, 1.5 + i * 0.6, { from: [LAYER_X(i) + 286, 570], to: [LAYER_X(i + 1) - 6, 570] })),
  ],
})

/**
 * The first hardware trial, in four steps: same room; the person next door with the radios kept in place (the path
 * through the wall is much weaker); check the same gesture gives the same change; then a new pair of rooms. A plan: no tag.
 */
const TRIAL = { y: 300, w: 367, h: 440 }, trialX = (i: number) => 180 + i * 397
const TRIAL_STEPS = ['1 · Same room', '2 · Next door', '3 · Check it repeats', '4 · New pair of rooms']
export const wallTrial = defineSequence({
  name: 'wall-trial', duration: 12, room: false,
  beats: [
    dim(0), // opaque: usable as a slide
    stage('heading', 0.2, 0.7, { x: 180, y: 220, text: 'The first hardware trial' }),
    ...TRIAL_STEPS.map((text, i) => stage('trial', 0.8 + i * 2.1, 2.6 + i * 2.1, { x: trialX(i), y: TRIAL.y, w: TRIAL.w, h: TRIAL.h, text, step: i + 1, ease: 'linear' })),
    caption('Radios stay put; only the person moves', 9.6),
  ],
})
