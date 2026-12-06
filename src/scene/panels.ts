import { Vector3, type Camera } from 'three'
import { fieldAt, K, MAX_REFLECTORS, WAVE, wallEffect, type IntroShell, type WaveScene } from './waveMath'

/**
 * Wave ↔ panel contract. Floating panels marked `data-wave-reflector` are tracked here:
 * - the panel edge that faces the room (the side with the most canvas beyond it) defines a plane through the camera;
 *   the two largest panels become mirrors for the waves (image sources in the shader);
 * - `--wave-hit` (−1..1) is written on every panel: the wave where the room meets that edge;
 * - a `wavehit` CustomEvent fires on each crest arrival at that edge, while playing and after the opening ripple:
 *   detail { strength 0..1 (the wave's local strength, gentler past the wall), y 0..1 (top→bottom, where on the panel
 *   the crest meets it), x 0..1 (left→right, same point), edge: 'left' | 'right' | 'top' | 'bottom' }.
 * Everything is allocation-free per frame except the (rare) event objects.
 */
export interface Panel {
  el: HTMLElement
  visible: boolean
  area: number
  side: number                                  // 0 left, 1 right, 2 top, 3 bottom
  x0: number; y0: number; x1: number; y1: number // room-facing edge in canvas pixels (top→bottom / left→right)
  rectLeft: number; rectTop: number; rectWidth: number; rectHeight: number // in canvas pixels
  e0x: number; e0y: number; e1x: number; e1y: number // the same edge in NDC
  nx: number; ny: number; nz: number; d: number      // plane through the camera, unit normal towards the room
  px: number; py: number; pz: number                 // where the transmitter's wave first meets the edge
  along: number                                      // 0..1 along the edge of that point
  prev: number                                       // last normalised wave value there (NaN = no history)
  lastEvent: number
  lastHit: string
}

const SAMPLES = 9
const THRESHOLD = 0.7     // a crest has arrived when the normalised wave rises through this
const MIN_GAP_MS = 600    // safety cap; crests arrive once per wave period (≈1.4 s)
const SIDES = ['left', 'right', 'top', 'bottom'] as const

const dir = new Vector3(), d0 = new Vector3(), d1 = new Vector3(), normal = new Vector3()
/** Unit direction of the camera ray through an NDC point. */
function rayTo(x: number, y: number, camera: Camera, out: Vector3) { return out.set(x, y, 0.5).unproject(camera).sub(camera.position).normalize() }

export class PanelTracker {
  panels: Panel[] = []
  /** The panels the shader uses as mirrors (largest first); entries may be null. */
  mirrors: (Panel | null)[] = Array.from({ length: MAX_REFLECTORS }, () => null)
  private frame = 0

  /** Re-scan the DOM for marked panels. */
  private scan() {
    const found = document.querySelectorAll<HTMLElement>('[data-wave-reflector]')
    for (let i = this.panels.length - 1; i >= 0; i--) {
      const p = this.panels[i]
      let still = false
      for (let j = 0; j < found.length; j++) if (found[j] === p.el) { still = true; break }
      if (!still || !p.el.isConnected) { p.el.style.removeProperty('--wave-hit'); this.panels.splice(i, 1) }
    }
    for (let j = 0; j < found.length; j++) {
      const el = found[j]
      if (!this.panels.some(p => p.el === el)) this.panels.push({ el, visible: false, area: 0, side: 0, x0: 0, y0: 0, x1: 0, y1: 0, rectLeft: 0, rectTop: 0, rectWidth: 1, rectHeight: 1, e0x: 0, e0y: 0, e1x: 0, e1y: 0, nx: 0, ny: 0, nz: 0, d: 0, px: 0, py: 0, pz: 0, along: 0.5, prev: Number.NaN, lastEvent: -Infinity, lastHit: '' })
    }
  }

  /** Read the panels' boxes (DOM reads; done a few times a second). */
  private measure(canvas: HTMLCanvasElement) {
    const c = canvas.getBoundingClientRect()
    for (const p of this.panels) {
      const r = p.el.getBoundingClientRect()
      const left = Math.max(r.left, c.left), right = Math.min(r.right, c.right), top = Math.max(r.top, c.top), bottom = Math.min(r.bottom, c.bottom)
      const shown = r.width >= 1 && r.height >= 1 && right - left >= 1 && bottom - top >= 1 && (p.el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) ?? true)
      const spaceL = r.left - c.left, spaceR = c.right - r.right, spaceT = r.top - c.top, spaceB = c.bottom - r.bottom
      const most = Math.max(spaceL, spaceR, spaceT, spaceB)
      p.visible = shown && most >= 24 && c.width > 0 && c.height > 0
      if (!p.visible) continue
      p.side = most === spaceL ? 0 : most === spaceR ? 1 : most === spaceT ? 2 : 3
      p.area = (right - left) * (bottom - top)
      p.rectLeft = r.left - c.left; p.rectTop = r.top - c.top; p.rectWidth = r.width; p.rectHeight = r.height
      const L = left - c.left, R = right - c.left, T = top - c.top, B = bottom - c.top
      if (p.side === 0) { p.x0 = p.x1 = L; p.y0 = T; p.y1 = B }
      else if (p.side === 1) { p.x0 = p.x1 = R; p.y0 = T; p.y1 = B }
      else if (p.side === 2) { p.y0 = p.y1 = T; p.x0 = L; p.x1 = R }
      else { p.y0 = p.y1 = B; p.x0 = L; p.x1 = R }
      p.e0x = p.x0 / c.width * 2 - 1; p.e0y = 1 - p.y0 / c.height * 2
      p.e1x = p.x1 / c.width * 2 - 1; p.e1y = 1 - p.y1 / c.height * 2
    }
  }

  /** Plane through the camera and the edge, and the edge point the transmitter's wave reaches first. */
  private place(p: Panel, camera: Camera, scene: WaveScene, canvas: HTMLCanvasElement) {
    rayTo(p.e0x, p.e0y, camera, d0); rayTo(p.e1x, p.e1y, camera, d1)
    normal.crossVectors(d0, d1)
    if (normal.lengthSq() < 1e-12) { p.visible = false; return }
    normal.normalize()
    // Orient the normal towards the room: a ray just beyond the edge on the room side.
    const push = 40 / Math.max(canvas.clientWidth, 1) * 2, pushY = 40 / Math.max(canvas.clientHeight, 1) * 2
    const mx = (p.e0x + p.e1x) / 2 + (p.side === 0 ? -push : p.side === 1 ? push : 0), my = (p.e0y + p.e1y) / 2 + (p.side === 2 ? pushY : p.side === 3 ? -pushY : 0)
    if (rayTo(mx, my, camera, dir).dot(normal) < 0) normal.negate()
    p.nx = normal.x; p.ny = normal.y; p.nz = normal.z
    p.d = normal.dot(camera.position)
    // Along each sample ray, the point closest to the transmitter; keep the one the wave reaches first.
    const tx = scene.sources[0], cam = camera.position
    let best = Infinity
    for (let i = 0; i < SAMPLES; i++) {
      const f = i / (SAMPLES - 1)
      rayTo(p.e0x + (p.e1x - p.e0x) * f, p.e0y + (p.e1y - p.e0y) * f, camera, dir)
      const t = Math.max(0.5, (tx.x - cam.x) * dir.x + (tx.y - cam.y) * dir.y + (tx.z - cam.z) * dir.z)
      const x = cam.x + dir.x * t + normal.x * 0.1, y = cam.y + dir.y * t + normal.y * 0.1, z = cam.z + dir.z * t + normal.z * 0.1
      const phase = K * Math.hypot(x - tx.x, y - tx.y, z - tx.z) + wallEffect(tx.x, tx.y, tx.z, x, y, z, scene.wall).lag
      if (phase < best - 1e-6) { best = phase; p.px = x; p.py = y; p.pz = z; p.along = f }
    }
  }

  /** Call every frame; does its work every 2nd frame. */
  update(camera: Camera, canvas: HTMLCanvasElement, scene: WaveScene, time: number, playing: boolean, intro: IntroShell, introDone: boolean) {
    this.frame++
    if (this.frame % 2 !== 0) return
    const rescan = this.frame % 30 === 2
    if (rescan) this.scan()
    if (rescan || this.frame % 16 === 0) this.measure(canvas)
    const now = performance.now()
    for (const p of this.panels) {
      if (p.visible) this.place(p, camera, scene, canvas)
      let hit = 0
      if (p.visible) {
        const v = fieldAt(p.px, p.py, p.pz, time, scene, intro)
        const wave = v.env > 1e-6 ? Math.max(-1, Math.min(1, v.h / v.env)) : 0
        const strength = Math.min(1, v.env * WAVE.gain)
        if (playing || !introDone) hit = wave * strength // at rest while paused
        if (playing && introDone) {
          if (p.prev < THRESHOLD && wave >= THRESHOLD && now - p.lastEvent >= MIN_GAP_MS && strength > 0.02) {
            p.lastEvent = now
            const sx = p.x0 + (p.x1 - p.x0) * p.along, sy = p.y0 + (p.y1 - p.y0) * p.along
            const x = Math.max(0, Math.min(1, (sx - p.rectLeft) / p.rectWidth)), y = Math.max(0, Math.min(1, (sy - p.rectTop) / p.rectHeight))
            p.el.dispatchEvent(new CustomEvent('wavehit', { detail: { strength: Math.round(strength * 1000) / 1000, y, x, edge: SIDES[p.side] } }))
          }
          p.prev = wave
        } else p.prev = Number.NaN
      } else p.prev = Number.NaN
      const text = hit.toFixed(3)
      if (text !== p.lastHit) { p.el.style.setProperty('--wave-hit', text); p.lastHit = text }
    }
    // Mirrors: the two largest visible panels.
    let first: Panel | null = null, second: Panel | null = null
    for (const p of this.panels) {
      if (!p.visible) continue
      if (!first || p.area > first.area) { second = first; first = p } else if (!second || p.area > second.area) second = p
    }
    this.mirrors[0] = first
    this.mirrors[1] = second
  }

  /** Waves at rest (paused): the panels settle. */
  rest() { for (const p of this.panels) { p.prev = Number.NaN; if (p.lastHit !== '0.000') { p.el.style.setProperty('--wave-hit', '0'); p.lastHit = '0.000' } } }

  dispose() { for (const p of this.panels) p.el.style.removeProperty('--wave-hit'); this.panels = [] }
}
