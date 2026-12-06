import { useEffect, useState, type ReactNode } from 'react'
import { Switch } from 'glisse'
import { ChevronRight } from 'lucide-react'

/**
 * Wraps one Glisse control (Button, Select, Switch, SegmentedControl) with a corner-lit specular ring: bright on the
 * top-left curve, a softer echo on the bottom-right, nothing along the straight edges. `fill` stretches the control.
 */
export function Spec({ children, fill = false, className = '' }: { children: ReactNode; fill?: boolean; className?: string }) {
  return <span className={`spec${fill ? ' fill' : ''}${className ? ` ${className}` : ''}`}>{children}</span>
}

/** A Liquid Glass switch named by its visible label. `children` (e.g. an InfoTip) sits after the label. */
export function SwitchRow({ label, checked, onChange, children }: {
  label: string; checked: boolean; onChange: (checked: boolean) => void; children?: ReactNode
}) {
  return <div className="switch-row">
    <label><span>{label}</span><Spec><Switch checked={checked} onCheckedChange={onChange}/></Spec></label>
    {children}
  </div>
}

/** A compact row that opens to show more (native <details>). Pass `open` + `onToggle` to control it. */
export function Fold({ title, value, open, onToggle, className = '', children }: {
  title: string; value?: ReactNode; open?: boolean; onToggle?: (open: boolean) => void; className?: string; children: ReactNode
}) {
  return <details className={`fold ${className}`} open={open} onToggle={e => onToggle?.(e.currentTarget.open)}>
    <summary>
      <span className="fold-title">{title}</span>
      {value != null && <span className="fold-value">{value}</span>}
      <ChevronRight className="fold-chevron" size={15} aria-hidden/>
    </summary>
    <div className="fold-body">{children}</div>
  </details>
}

export function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches)
  useEffect(() => {
    const list = window.matchMedia(query)
    const update = () => setMatches(list.matches)
    update()
    list.addEventListener('change', update)
    return () => list.removeEventListener('change', update)
  }, [query])
  return matches
}
