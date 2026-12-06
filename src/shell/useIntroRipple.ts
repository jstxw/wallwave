import { useLayoutEffect, useState, type RefObject } from 'react'
import { introEnabled, introProgress, introState } from '../ui/intro'
import { ringMap, rippleFilters } from './rippleMap'

/*
 * Opening ripple for the floating UI.
 *
 * While the page loads (<html data-intro="waiting">, progress 0) everything stays hidden behind the background.
 * Then a wavefront spreads at constant speed from the centre of the window (radius: introWaveRadius).
 * Elements marked `data-intro`, the children of `data-intro-children` and the in-scene labels are masked with a
 * soft radial reveal that follows it
 * (CSS in style.css, driven by --intro-r and per-element --intro-x/--intro-y). Content wrappers marked
 * `data-intro-ripple` get an SVG displacement filter only while the ring crosses them, so letters and controls
 * wobble as if seen through water, then settle crisp. Nothing hidden takes clicks: an element or control
 * becomes clickable once the ring has fully passed it. Everything is removed when the intro ends.
 */

/** Ring radius at progress 1, relative to the half-diagonal of the window: the band has cleared every corner. */
const OVERSHOOT = 1.18
/** Half-width of the distortion band, relative to the ring radius. */
const BAND = 0.14
/** Where the ring sits in the displacement map, relative to the map's half-size. */
const RING_IN_MAP = 0.75
/** Content inside this fraction of the ring radius is fully shown (keep in step with the mask in style.css). */
const OPAQUE = 0.94
// Glass is masked on the glass element itself (a masked ancestor would stop it frosting what's behind).
const TARGETS = '[data-intro], [data-intro-children] > :not(:has(.lg-glass)), [data-intro-children] .lg-glass, .object-label, .probe-label'
const CONTROLS = ':is([data-intro], [data-intro-children] > *) :is(button, input, select, summary, label):not([data-revealed])'

/** Radius of the DOM wavefront in CSS px at intro progress p (0..1): constant speed from the window centre. */
export function introWaveRadius(p: number, width = window.innerWidth, height = window.innerHeight) {
  return p * OVERSHOOT * Math.hypot(width / 2, height / 2)
}

const farthest = (r: DOMRect, cx: number, cy: number) =>
  Math.hypot(Math.max(Math.abs(r.left - cx), Math.abs(r.right - cx)), Math.max(Math.abs(r.top - cy), Math.abs(r.bottom - cy)))
const nearest = (r: DOMRect, cx: number, cy: number) =>
  Math.hypot(Math.max(r.left - cx, 0, cx - r.right), Math.max(r.top - cy, 0, cy - r.bottom))

/** Runs the opening ripple inside `root`. Returns true while it plays: give `root` the `intro` class then. */
export function useIntroRipple(root: RefObject<HTMLElement | null>) {
  const [playing, setPlaying] = useState(() => introEnabled && introState() !== 'done')

  useLayoutEffect(() => {
    const app = root.current
    if (!playing || !app) return
    const href = ringMap({ size: 256, ring: RING_IN_MAP, width: BAND * RING_IN_MAP, periods: 1 })
    const filters = href ? rippleFilters('wallwave-intro', 6, href) : null
    let raf = 0

    const frame = () => {
      const p = introProgress()
      const cx = window.innerWidth / 2, cy = window.innerHeight / 2
      const radius = introWaveRadius(p)
      app.style.setProperty('--intro-r', `${radius.toFixed(1)}px`)

      for (const el of app.querySelectorAll<HTMLElement>(TARGETS)) {
        const box = el.getBoundingClientRect()
        el.style.setProperty('--intro-x', `${(cx - box.left).toFixed(1)}px`)
        el.style.setProperty('--intro-y', `${(cy - box.top).toFixed(1)}px`)
        if (!el.hasAttribute('data-revealed') && farthest(box, cx, cy) <= radius * OPAQUE) el.setAttribute('data-revealed', '')
      }
      for (const el of app.querySelectorAll<HTMLElement>(CONTROLS)) {
        const box = el.getBoundingClientRect()
        if (box.width > 0 && farthest(box, cx, cy) <= radius * OPAQUE) el.setAttribute('data-revealed', '')
      }

      // Distort only what the ring is crossing right now; everything else stays unfiltered and crisp.
      app.querySelectorAll<HTMLElement>('[data-intro-ripple]').forEach((el, i) => {
        const slot = filters?.slots[i]
        const box = el.getBoundingClientRect()
        const band = BAND * radius
        if (!slot || farthest(box, cx, cy) < radius - band || nearest(box, cx, cy) > radius + band) {
          el.style.removeProperty('filter')
          return
        }
        slot.place(cx - box.left, cy - box.top, radius / RING_IN_MAP)
        slot.scale(14 * (1 - 0.45 * p))
        el.style.filter = `url(#${slot.id})`
      })

      if (p < 1) raf = requestAnimationFrame(frame)
      else setPlaying(false)
    }
    frame()

    return () => {
      cancelAnimationFrame(raf)
      filters?.remove()
      app.style.removeProperty('--intro-r')
      for (const el of app.querySelectorAll<HTMLElement>(`${TARGETS}, [data-intro-ripple], [data-revealed]`)) {
        el.style.removeProperty('--intro-x')
        el.style.removeProperty('--intro-y')
        el.style.removeProperty('filter')
        el.removeAttribute('data-revealed')
      }
    }
  }, [playing, root])

  return playing
}
