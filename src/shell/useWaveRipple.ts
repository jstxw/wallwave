import { useEffect, type RefObject } from 'react'
import { ringMap, rippleFilters, type RippleSlot } from './rippleMap'

/*
 * Waves from the transmitter ripple the words on the floating glass.
 *
 * Each time a wave crest reaches a [data-wave-reflector] surface, the 3D scene dispatches
 *   surface.dispatchEvent(new CustomEvent('wavehit', { detail: { strength: 0..1, x: 0..1, y: 0..1, edge } }))
 * where (x, y) is where the crest meets the edge that faces the room. This runs one short ripple through the
 * surface's content layer: a curved band entering from that edge at y and crossing the surface, distorting
 * text and controls as if seen through moving water (up to PEAK px × strength), then leaving them crisp.
 * The SVG filter is attached only while a ripple runs. A new hit restarts the ripple from its own point.
 * No ripple while someone types or picks in a field inside the surface, while a pointer is down,
 * under reduced motion, in low-power mode (html[data-perf="low"]) or during the opening ripple.
 */

const DURATION = 620
/** Peak displacement in px at full strength (feDisplacementMap's scale is peak-to-peak, so 2 × PEAK). */
const PEAK = 6
const RING_IN_MAP = 0.9
/** Half-width of the band relative to the map's half-size: ~25 px as it enters, widening to ~90 px as it spreads. */
const BAND = 0.14

let map: string | null | undefined
let pointerDown = false
let listening = false
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Which edge faces the room: the side with the most window beyond it (the same rule the scene uses). */
function roomSide(el: HTMLElement): 'left' | 'right' | 'top' | 'bottom' {
  const r = el.getBoundingClientRect()
  const space = { left: r.left, right: window.innerWidth - r.right, top: r.top, bottom: window.innerHeight - r.bottom }
  return (Object.keys(space) as (keyof typeof space)[]).reduce((a, b) => space[b] > space[a] ? b : a)
}

export function useWaveRipple(surface: RefObject<HTMLElement | null>, content: RefObject<HTMLElement | null>, enabled: boolean) {
  useEffect(() => {
    const el = surface.current, body = content.current
    if (!enabled || !el || !body) return
    if (!listening) {
      listening = true
      window.addEventListener('pointerdown', () => { pointerDown = true }, true)
      for (const type of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(type, () => { pointerDown = false }, true)
    }
    let filters: { slots: RippleSlot[]; remove: () => void } | null = null
    let raf = 0, start = 0, strength = 0, along = 0.5
    let side: ReturnType<typeof roomSide> = 'left'

    const typing = () => !!body.querySelector('input:focus, select:focus, textarea:focus')
    const quiet = () => pointerDown || typing() || reducedMotion() || document.hidden
      || document.documentElement.dataset.perf === 'low' || !!el.closest('.intro')
    const stop = () => {
      cancelAnimationFrame(raf)
      raf = 0
      body.style.removeProperty('filter')
    }
    const frame = (now: number) => {
      // rAF timestamps can be a little older than the hit's performance.now().
      const t = Math.max(0, (now - start) / DURATION)
      if (t >= 1 || !filters || quiet()) return stop()
      const width = body.offsetWidth, height = body.offsetHeight
      const across = side === 'left' || side === 'right' ? width : height
      // A ring centred a little outside the room-facing edge, so the front is gently curved and arrives at `along` first.
      const lead = Math.min(across * 0.6, 200)
      const radius = lead + across * 1.5 * (1 - (1 - t) ** 1.6)
      const x = side === 'left' ? -lead : side === 'right' ? width + lead : along * width
      const y = side === 'top' ? -lead : side === 'bottom' ? height + lead : along * height
      filters.slots[0].place(x, y, radius / RING_IN_MAP)
      // Eased in and out over the ripple.
      const envelope = Math.sin(Math.PI * Math.min(1, t * 1.12)) ** 1.3
      filters.slots[0].scale(2 * PEAK * strength * envelope)
      body.style.filter = `url(#${filters.slots[0].id})`
      raf = requestAnimationFrame(frame)
    }
    const onHit = (event: Event) => {
      if (quiet()) return
      const detail = (event as CustomEvent<{ strength?: number; x?: number; y?: number; edge?: ReturnType<typeof roomSide> }>).detail ?? {}
      const unit = (v: unknown, fallback: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : fallback }
      strength = unit(detail.strength, 1)
      if (strength < 0.02) return
      if (map === undefined) map = ringMap({ size: 512, ring: RING_IN_MAP, width: BAND, periods: 1.5 })
      if (!map) return
      filters ??= rippleFilters(`wallwave-wave-${Math.random().toString(36).slice(2, 7)}`, 1, map)
      side = detail.edge && ['left', 'right', 'top', 'bottom'].includes(detail.edge) ? detail.edge : roomSide(el)
      along = unit(side === 'left' || side === 'right' ? detail.y : detail.x, 0.5)
      start = performance.now()
      if (!raf) raf = requestAnimationFrame(frame)
    }
    const onInteract = () => { if (raf && quiet()) stop() }

    el.addEventListener('wavehit', onHit)
    el.addEventListener('focusin', onInteract)
    el.addEventListener('pointerdown', stop)
    return () => {
      el.removeEventListener('wavehit', onHit)
      el.removeEventListener('focusin', onInteract)
      el.removeEventListener('pointerdown', stop)
      stop()
      filters?.remove()
    }
  }, [surface, content, enabled])
}
