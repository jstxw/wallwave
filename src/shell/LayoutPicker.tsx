import { memo } from 'react'
import { SegmentedControl } from 'glisse'
import type { Preset } from '../model'

type Layout = Exclude<Preset, 'new-space'>

const layouts: { id: Layout; name: string }[] = [
  { id: 'same-room', name: 'Same room' },
  { id: 'through-wall', name: 'Through wall' },
  { id: 'changed-room', name: 'Other room' },
]

/** A tiny floor plan: transmitter, receiver, person and wall. */
function Plan({ id }: { id: Layout }) {
  const wall = id === 'same-room' ? [37, 5, 37, 25] : id === 'through-wall' ? [22, 4, 22, 26] : [15, 5, 31, 25]
  const dots = id === 'same-room' ? { tx: [9, 21], rx: [9, 9], person: [25, 15] }
    : id === 'through-wall' ? { tx: [9, 21], rx: [9, 9], person: [33, 15] }
      : { tx: [8, 7], rx: [15, 24], person: [35, 8] }
  return <svg className="plan" viewBox="0 0 44 30" aria-hidden="true">
    <rect className="plan-room" x="1" y="1" width="42" height="28" rx="6"/>
    <line className="plan-wall" x1={wall[0]} y1={wall[1]} x2={wall[2]} y2={wall[3]}/>
    <circle className="plan-tx" cx={dots.tx[0]} cy={dots.tx[1]} r="2.6"/>
    <circle className="plan-rx" cx={dots.rx[0]} cy={dots.rx[1]} r="2.6"/>
    <circle className="plan-person" cx={dots.person[0]} cy={dots.person[1]} r="3.2"/>
  </svg>
}

/**
 * A small preview of the current layout, beside the "Layout" heading. The plans cross-fade when the layout changes;
 * the "new room" shows the through-wall plan turned the way the new room is turned.
 */
export const LayoutPreview = memo(function LayoutPreview({ preset }: { preset: Preset }) {
  return <span className="layout-preview" data-new-room={preset === 'new-space' ? '' : undefined} aria-hidden="true">
    {layouts.map(layout => <span key={layout.id} className="layout-preview-plan"
      data-shown={preset === layout.id || (preset === 'new-space' && layout.id === 'through-wall') ? '' : undefined}>
      <Plan id={layout.id}/>
    </span>)}
  </span>
})

// Text only, one weight for every segment: the glass thumb alone shows the choice.
const items = layouts.map(layout => ({ value: layout.id, label: <span className="segment-label">{layout.name}</span> }))

/** The three layouts as a Liquid Glass segmented control. None is selected in the "new room". */
function LayoutPicker({ preset, onPick }: { preset: Preset; onPick: (id: Layout) => void }) {
  return <SegmentedControl className="layout-picker" aria-label="Layout" size="lg" items={items}
    value={preset === 'new-space' ? null : preset} onValueChange={value => onPick(value as Layout)}/>
}

export default memo(LayoutPicker)
