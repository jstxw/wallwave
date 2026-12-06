import { useState, type KeyboardEvent } from 'react'
import { useWidth } from './useWidth'
import { percent, type SplitResult } from './types'

/** Bar with a square end at the baseline and a 4px rounded data end. */
function barPath(x: number, y: number, w: number, h: number, r = 4) {
  if (w <= 0) return ''
  const rr = Math.min(r, w, h / 2)
  return `M${x},${y}h${w - rr}a${rr},${rr} 0 0 1 ${rr},${rr}v${h - 2 * rr}a${rr},${rr} 0 0 1 ${-rr},${rr}h${-(w - rr)}z`
}

const REF_BAND = 40
const ROW = 48
const BAR = 16
const AXIS_BAND = 22
const TIP_W = 248

/**
 * Accuracy per test condition as a meter list (0–100% track per row), with a line for
 * "always guessing walking". Values are printed; hover or arrow keys show the details.
 */
export default function AccuracyChart({ splits }: { splits: SplitResult[] }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [active, setActive] = useState<number | null>(null)
  const narrow = width < 460
  const labelW = narrow ? 116 : 148
  // Room for the big numbers (22px; 17px on narrow screens).
  const valueW = narrow ? 64 : 88
  const x0 = labelW
  const plotW = Math.max(40, width - labelW - valueW)
  const x = (v: number) => x0 + v * plotW
  const height = REF_BAND + splits.length * ROW + AXIS_BAND
  const baseline = splits.reduce((sum, s) => sum + s.majorityBaseline, 0) / splits.length
  const refX = x(baseline)
  const refLabel = `Always guessing “walking” ≈ ${Math.round(baseline * 100)}%`
  // Keep the reference label inside the chart: estimate its width and clamp its centre.
  const refHalf = refLabel.length * 3.3
  const refLabelX = Math.min(Math.max(refX, refHalf), width - refHalf)
  const rowsEnd = REF_BAND + splits.length * ROW

  const summary = `Accuracy by test condition. ${splits.map(s => `${s.label}: ${percent(s.accuracy)}`).join('. ')}. `
    + `Always guessing “walking” scores about ${Math.round(baseline * 100)}% in every condition.`

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); setActive(a => a === null ? 0 : Math.min(splits.length - 1, a + 1)) }
    if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); setActive(a => a === null ? 0 : Math.max(0, a - 1)) }
    if (e.key === 'Escape') setActive(null)
  }
  const tip = active === null ? null : splits[active]
  // Upper rows show the readout below the bar, lower rows above it, so it stays inside the card.
  const above = active !== null && active >= splits.length / 2
  const tipTop = active === null ? 0 : REF_BAND + active * ROW + (above ? 6 : ROW - 6)
  const tipLeft = tip ? Math.min(Math.max(x(tip.accuracy) - 90, 0), Math.max(0, width - TIP_W)) : 0

  return <div className="chart accuracy-chart" ref={ref} tabIndex={0} onKeyDown={onKey}
    onFocus={() => setActive(a => a ?? 0)} onBlur={() => setActive(null)} onPointerLeave={() => setActive(null)}>
    <svg width={width} height={height} role="img" aria-label={summary} className={narrow ? 'is-narrow' : undefined}>
      {splits.map((s, i) => {
        const y = REF_BAND + i * ROW + (ROW - BAR) / 2
        return <g key={s.id} className={active === i ? 'is-active' : undefined}>
          <path className="chart-track" d={barPath(x0, y, plotW, BAR)}/>
          <path className="chart-bar" d={barPath(x0, y, x(s.accuracy) - x0, BAR)}/>
        </g>
      })}
      <line className="chart-ref-ring" x1={refX} x2={refX} y1={REF_BAND - 8} y2={rowsEnd - 6}/>
      <line className="chart-ref" x1={refX} x2={refX} y1={REF_BAND - 8} y2={rowsEnd - 6}/>
      <text className="chart-ref-label" x={refLabelX} y={REF_BAND - 16} textAnchor="middle">{refLabel}</text>
      {splits.map((s, i) => {
        const cy = REF_BAND + i * ROW + ROW / 2
        return <g key={s.id}>
          <text className="chart-row-label" x={0} y={cy} dominantBaseline="central">{s.label}</text>
          <text className="chart-value num" x={width} y={cy} textAnchor="end" dominantBaseline="central">{percent(s.accuracy)}</text>
          <rect className="chart-hit" x={0} y={REF_BAND + i * ROW} width={width} height={ROW} onPointerEnter={() => setActive(i)}/>
        </g>
      })}
      <text className="chart-tick num" x={x0} y={height - 4}>0%</text>
      <text className="chart-tick num" x={x0 + plotW} y={height - 4} textAnchor="end">100%</text>
    </svg>
    {tip && <div className={`chart-tooltip${above ? ' is-above' : ''}`} style={{ left: tipLeft, top: tipTop, width: TIP_W }} aria-hidden="true">
      <div className="chart-tooltip-row"><strong className="num">{percent(tip.accuracy)}</strong><span>{tip.label}</span></div>
      <div className="chart-tooltip-row"><strong className="num">{percent(tip.majorityBaseline)}</strong><span>always guessing “walking”</span></div>
      <div className="chart-tooltip-note"><span className="num">{tip.samples.toLocaleString('en-US')}</span> test samples</div>
    </div>}
  </div>
}
