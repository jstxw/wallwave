// Opening ripple, with a load buffer so it plays smoothly.
//
// 1. Waiting: the page shows only its background while the shell mounts, the 3D scene compiles its shaders and
//    renders its first frames, and the font loads. <html data-intro="waiting">.
// 2. Playing: once everything is ready AND a few frames in a row run smoothly (or after INTRO_MAX_WAIT_MS at most),
//    one wavefront spreads from the centre of the window, revealing the room and the UI. <html data-intro="playing">.
// 3. Done after INTRO_MS. <html data-intro="done">.
//
// The shell (App) calls introReady('shell') after it mounts; the Scene calls introReady('scene') after its shaders
// are compiled and its first frames are drawn. Both sides read the same clock: onIntroStart() / introProgress().

/** Length of the ripple itself, in milliseconds. */
export const INTRO_MS = 1600
/** Longest we wait for the page to be ready before playing anyway. */
export const INTRO_MAX_WAIT_MS = 1500

type Part = 'shell' | 'scene'

/** Off for reduced-motion users, with ?intro=off in the URL (tests), or VITE_INTRO=off. */
export const introEnabled = (() => {
  if (import.meta.env.VITE_INTRO === 'off') return false
  if (typeof window === 'undefined') return false
  if (new URLSearchParams(window.location.search).get('intro') === 'off') return false
  return !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
})()

let startedAt: number | null = null
const waitingFor = new Set<Part>(['shell', 'scene'])
const listeners = new Set<(startedAt: number) => void>()
const setState = (state: 'waiting' | 'playing' | 'done') => {
  if (typeof document !== 'undefined') document.documentElement.dataset.intro = state
}

function start() {
  if (startedAt !== null) return
  startedAt = performance.now()
  setState('playing')
  listeners.forEach(fn => fn(startedAt!))
  listeners.clear()
  window.setTimeout(() => setState('done'), INTRO_MS)
}

/** Resolves after `count` consecutive smooth frames (each under ~22 ms), or at the deadline. */
function smoothFrames(count: number, deadline: number) {
  return new Promise<void>(resolve => {
    let streak = 0, last = performance.now()
    const tick = (now: number) => {
      streak = now - last < 22 ? streak + 1 : 0
      last = now
      if (streak >= count || now >= deadline) resolve()
      else requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
}

const loadedAt = typeof performance !== 'undefined' ? performance.now() : 0
let settling = false
async function settleThenStart() {
  if (settling || startedAt !== null) return
  settling = true
  const deadline = loadedAt + INTRO_MAX_WAIT_MS
  await Promise.race([document.fonts?.ready ?? Promise.resolve(), new Promise(r => setTimeout(r, Math.max(0, deadline - performance.now())))])
  await smoothFrames(4, deadline)
  start()
}

if (typeof window !== 'undefined') {
  if (!introEnabled) {
    startedAt = loadedAt - INTRO_MS
    setState('done')
  } else {
    setState('waiting')
    window.setTimeout(start, INTRO_MAX_WAIT_MS) // hard cap: never keep people waiting
  }
}

/** Call once a part of the page is ready to be revealed ('shell' after mount; 'scene' after shaders + first frames). */
export function introReady(part: Part) {
  if (!introEnabled || startedAt !== null) return
  waitingFor.delete(part)
  if (waitingFor.size === 0) void settleThenStart()
}

/** Runs `fn` when the ripple starts (immediately if it already has). Returns an unsubscribe function. */
export function onIntroStart(fn: (startedAt: number) => void) {
  if (startedAt !== null) { fn(startedAt); return () => {} }
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

/** 0 while waiting, then 0 → 1 over INTRO_MS; 1 when finished or disabled. */
export function introProgress(now = performance.now()): number {
  if (!introEnabled) return 1
  if (startedAt === null) return 0
  return Math.min(1, Math.max(0, (now - startedAt) / INTRO_MS))
}

/** 'waiting' | 'playing' | 'done' */
export function introState(now = performance.now()): 'waiting' | 'playing' | 'done' {
  if (!introEnabled) return 'done'
  if (startedAt === null) return 'waiting'
  return now - startedAt >= INTRO_MS ? 'done' : 'playing'
}
