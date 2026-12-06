import type { HTMLAttributes } from 'react'
import { Glass } from 'glisse'

/**
 * Liquid glass is EXPERIMENTAL. Turn it off with ?glass=off in the URL or VITE_GLASS=off,
 * and every Surface falls back to a plain frosted panel (.surface-plain in theme.css).
 */
export const glassEnabled = (() => {
  if (import.meta.env.VITE_GLASS === 'off') return false
  if (typeof window === 'undefined') return true
  return new URLSearchParams(window.location.search).get('glass') !== 'off'
})()

/**
 * A floating panel or card. Uses Glisse's Glass when enabled. Its first child is a corner-lit specular ring
 * (.spec-ring in style.css): out of hit-testing and the accessibility tree.
 */
export default function Surface({ className = '', variant = 'regular', children, ...props }: HTMLAttributes<HTMLDivElement> & {
  variant?: 'regular' | 'clear'
}) {
  const ring = <span className="spec-ring" aria-hidden="true"/>
  if (glassEnabled) return <Glass variant={variant} className={`surface ${className}`} {...props}>{ring}{children}</Glass>
  return <div className={`surface surface-plain ${className}`} {...props}>{ring}{children}</div>
}
