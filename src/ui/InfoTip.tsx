import { useId, useState, type ReactNode } from 'react'

/**
 * A small "i" button that shows a short note on hover, focus or tap.
 * Use it for caveats and fine print so the main UI stays simple.
 */
export default function InfoTip({ label, children, placement = 'above' }: {
  /** Accessible name, e.g. "About the waves". */
  label: string
  children: ReactNode
  placement?: 'above' | 'below' | 'left'
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return <span className="infotip" data-open={open} data-placement={placement}
    onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
    <button type="button" className="infotip-button" aria-label={label} aria-describedby={id}
      aria-expanded={open} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
      onClick={() => setOpen(v => !v)} onKeyDown={e => { if (e.key === 'Escape') setOpen(false) }}>i</button>
    <span role="tooltip" id={id} className="infotip-bubble">{children}</span>
  </span>
}
