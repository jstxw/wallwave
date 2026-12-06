import { useId, useRef, type Ref } from 'react'
import { Button } from 'glisse'
import type { ThemeName } from '../palette'
import { Spec } from './fields'

/** How far a body sinks to hide below the horizon (in the icon's 24-unit box). */
const SINK = 'translateY(18px)'
/** Each half of the animation: the old body sets, then the new one rises. */
const HALF = 360
const EASE_IN = 'cubic-bezier(0.55, 0, 0.8, 0.3)'
const EASE_OUT = 'cubic-bezier(0.2, 0.7, 0.45, 1)'
/**
 * Lucide's crescent, scaled to the sun's size and shifted so its visual mass (not its bounding box) sits on the
 * icon's centre: its area centroid is 1.7 units down-left of its circle's centre, so move most of that back.
 */
const MOON = 'translate(12.85 11.15) scale(0.72) translate(-12 -12)'

/** The sun (day) or the crescent moon (night), centred; a short horizon low down clips whatever sinks below it. */
function ThemeIcon({ theme, svgRef }: { theme: ThemeName; svgRef: Ref<SVGSVGElement> }) {
  const clip = `ti-clip-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  return <svg ref={svgRef} className="theme-icon" data-icon-theme={theme} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <defs><clipPath id={clip}><rect x="-2" y="-6" width="28" height="27"/></clipPath></defs>
    <g clipPath={`url(#${clip})`}>
      <g className="ti-sun">
        <circle cx="12" cy="12" r="3.6"/>
        <g className="ti-rays">
          {Array.from({ length: 8 }, (_, i) => {
            const a = i * Math.PI / 4, c = Math.cos(a), s = Math.sin(a)
            return <line key={i} x1={12 + 5.7 * c} y1={12 + 5.7 * s} x2={12 + 7.5 * c} y2={12 + 7.5 * s}/>
          })}
        </g>
      </g>
      <g className="ti-moon">
        <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" transform={MOON} strokeWidth={2.5}/>
      </g>
    </g>
    <line className="ti-horizon" x1="4" y1="21.2" x2="20" y2="21.2"/>
  </svg>
}

/**
 * Light/dark switch, a Glisse icon Button: a sunset then a moonrise (or the reverse). The theme flips at the
 * midpoint, when the old body has just set, so the page turns to night as the moon rises. Clicks are ignored while
 * it runs; with reduced motion it swaps at once.
 */
export default function ThemeToggle({ theme, onToggle }: { theme: ThemeName; onToggle: () => void }) {
  const svg = useRef<SVGSVGElement>(null)
  const running = useRef(false)

  const click = async () => {
    if (running.current) return
    const icon = svg.current
    if (!icon || typeof icon.animate !== 'function' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return onToggle()
    running.current = true
    const part = (name: string) => icon.querySelector<SVGGElement | SVGLineElement>(`.${name}`)!
    const sun = part('ti-sun'), rays = part('ti-rays'), moon = part('ti-moon'), horizon = part('ti-horizon')
    const toDark = theme === 'light'
    const setting = toDark ? sun : moon, rising = toDark ? moon : sun
    const timing = (easing: string): KeyframeAnimationOptions => ({ duration: HALF, easing, fill: 'forwards' })

    const dawn = horizon.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, fill: 'forwards' })
    const down = [setting.animate([{ transform: 'translateY(0)' }, { transform: SINK }], timing(EASE_IN))]
    if (toDark) down.push(rays.animate([{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(0.35)', opacity: 0 }], timing(EASE_IN)))
    const up: Animation[] = []
    try {
      await Promise.all(down.map(a => a.finished))
      onToggle()
      up.push(rising.animate([{ transform: SINK }, { transform: 'translateY(0)' }], timing(EASE_OUT)))
      if (!toDark) up.push(rays.animate([{ transform: 'scale(0.35)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], timing(EASE_OUT)))
      await Promise.all(up.map(a => a.finished))
      const dusk = horizon.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' })
      await dusk.finished
      dusk.cancel()
    } catch {
      // Cancelled (e.g. the icon unmounted).
    } finally {
      for (const a of [dawn, ...down, ...up]) a.cancel()
      running.current = false
    }
  }

  return <Spec className="theme-toggle"><Button size="lg" icon={<ThemeIcon theme={theme} svgRef={svg}/>}
    aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} title={theme === 'dark' ? 'Light mode' : 'Dark mode'} onClick={click}/></Spec>
}
