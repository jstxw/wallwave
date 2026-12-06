// The label a sequence shows next to an object, e.g. "Person raised hand" at the receiver: a glass pill with the
// object's colour dot. Rendered by the Scene inside drei <Html> at the anchor. Its entrance (fade, scale, blur) follows
// the sequence's own clock frame by frame (no CSS transitions), so a frame-by-frame recording looks the same as live.
import { useEffect, useLayoutEffect, useRef, type CSSProperties } from 'react'
import { Glass } from 'glisse'
import type { ObjectId } from '../model'
import { glassEnabled } from '../ui/Surface'
import { demoState, onDemoFrame } from './store'
import './demo.css'

export default function DemoCallout({ text, opacity, anchor }: { text: string; opacity: number; anchor?: ObjectId }) {
  const ref = useRef<HTMLDivElement>(null)
  const dot = anchor ?? demoState.callout?.anchor ?? 'rx'
  const show = (value: number) => {
    const el = ref.current
    if (!el) return
    const v = Math.min(1, Math.max(0, value))
    el.style.setProperty('--in', v.toFixed(4))
    el.toggleAttribute('data-settled', v > 0.999)
  }
  useLayoutEffect(() => show(opacity), [opacity])
  // Between React renders, follow the live value the sequence writes every frame.
  useEffect(() => onDemoFrame(() => { const c = demoState.callout; if (c?.text === text) show(c.opacity) }), [text])
  const content = <><i className="demo-callout-dot" aria-hidden="true"/><span>{text}</span></>
  const style = { '--dot': `var(--${dot})` } as CSSProperties
  return glassEnabled
    ? <Glass ref={ref} variant="regular" className="demo-callout" style={style} role="status">{content}</Glass>
    : <div ref={ref} className="demo-callout surface-plain" style={style} role="status">{content}</div>
}
