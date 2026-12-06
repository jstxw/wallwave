import { useState, type KeyboardEvent } from 'react'
import { useWidth } from './useWidth'
import { percent, type ModelRun } from './types'

/** Bar with a square end at the baseline and a 4px rounded data end. */
function barPath(x: number, y: number, w: number, h: number, r = 4) {
  if (w <= 0) return ''
  const rr = Math.min(r, w, h / 2)
  return `M${x},${y}h${w - rr}a${rr},${rr} 0 0 1 ${rr},${rr}v${h - 2 * rr}a${rr},${rr} 0 0 1 ${-rr},${rr}h${-(w - rr)}z`
}

const REF_BAND = 34
const LABEL_LINE = 30
const BAR = 10
const BAR_GAP = 2
const ROW_GAP = 22
const ROW = LABEL_LINE + 2 * BAR + BAR_GAP + ROW_GAP
const AXIS_BAND = 20
const TIP_W = 248
const f1 = (v: number) => v.toFixed(2)

/**
 * Accuracy per test condition for both models: a pair of thin bars per condition (from scratch in gray,
 * pretrained in the accent) on 0–100% tracks, with a line for "always guessing walking". The values are
 * printed as "scratch → pretrained"; hover or arrow keys show the details.
 */
export default function AccuracyChart({ scratch, pretrained }: { scratch: ModelRun; pretrained: ModelRun }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [active, setActive] = useState<number | null>(null)
  const rows = scratch.splits.map((s, i) => ({ split: s, before: s, after: pretrained.splits[i] }))
  const narrow = width < 460
  const plotW = Math.max(40, width)
  const x = (v: number) => v * plotW
  const rowTop = (i: number) => REF_BAND + i * ROW
  const barsTop = (i: number) => rowTop(i) + LABEL_LINE
  const rowsEnd = REF_BAND + rows.length * ROW - ROW_GAP
  const height = rowsEnd + AXIS_BAND + 6
  const baseline = rows.reduce((sum, r) => sum + r.split.majorityBaseline, 0) / rows.length
  const refX = x(baseline)
  const refLabel = `Always guessing “walking” ≈ ${Math.round(baseline * 100)}%`
  // Keep the reference label inside the chart: estimate its width and clamp its centre.
  const refHalf = refLabel.length * 3.3
  const refLabelX = Math.min(Math.max(refX, refHalf), width - refHalf)

  const summary = `Accuracy by test condition, from scratch → pretrained. `
    + rows.map(r => `${r.split.label}: ${percent(r.before.accuracy)} → ${percent(r.after.accuracy)}`).join('. ')
    + `. Always guessing “walking” scores about ${Math.round(baseline * 100)}% in every condition.`

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); setActive(a => a === null ? 0 : Math.min(rows.length - 1, a + 1)) }
    if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); setActive(a => a === null ? 0 : Math.max(0, a - 1)) }
    if (e.key === 'Escape') setActive(null)
  }
  const tip = active === null ? null : rows[active]
  // Upper rows show the readout below the bars, lower rows above them, so it stays inside the card.
  const above = active !== null && active >= rows.length / 2
  const tipTop = active === null ? 0 : (above ? rowTop(active) + LABEL_LINE - 6 : barsTop(active) + 2 * BAR + BAR_GAP + 8)
  const tipLeft = tip ? Math.min(Math.max(x(Math.max(tip.before.accuracy, tip.after.accuracy)) - 120, 0), Math.max(0, width - TIP_W)) : 0

  return <div className="chart accuracy-chart" ref={ref} tabIndex={0} onKeyDown={onKey}
    onFocus={() => setActive(a => a ?? 0)} onBlur={() => setActive(null)} onPointerLeave={() => setActive(null)}>
    <svg width={width} height={height} role="img" aria-label={summary} className={narrow ? 'is-narrow' : undefined}>
      {rows.map((r, i) => <g key={r.split.id} className={active === i ? 'is-active' : undefined}>
        {([['is-scratch', r.before], ['is-pretrained', r.after]] as const).map(([className, s], k) => {
          const y = barsTop(i) + k * (BAR + BAR_GAP)
          return <g key={className}>
            <path className="chart-track" d={barPath(0, y, plotW, BAR)}/>
            <path className={`chart-bar ${className}`} d={barPath(0, y, x(s.accuracy), BAR)}/>
          </g>
        })}
      </g>)}
      <line className="chart-ref-ring" x1={refX} x2={refX} y1={REF_BAND - 8} y2={rowsEnd + 4}/>
      <line className="chart-ref" x1={refX} x2={refX} y1={REF_BAND - 8} y2={rowsEnd + 4}/>
      <text className="chart-ref-label" x={refLabelX} y={REF_BAND - 16} textAnchor="middle">{refLabel}</text>
      {rows.map((r, i) => {
        const baselineY = rowTop(i) + LABEL_LINE - 9
        return <g key={r.split.id}>
          <text className="chart-row-label" x={0} y={baselineY}>{r.split.label}</text>
          <text className="chart-value num" x={width} y={baselineY} textAnchor="end">
            <tspan className="chart-value-before">{percent(r.before.accuracy)}</tspan>
            <tspan className="chart-value-arrow" dx={narrow ? 5 : 7}>→</tspan>
            <tspan dx={narrow ? 5 : 7}>{percent(r.after.accuracy)}</tspan>
          </text>
          <rect className="chart-hit" x={0} y={rowTop(i) - ROW_GAP / 2} width={width} height={ROW} onPointerEnter={() => setActive(i)}/>
        </g>
      })}
      <text className="chart-tick num" x={0} y={height - 4}>0%</text>
      <text className="chart-tick num" x={plotW} y={height - 4} textAnchor="end">100%</text>
    </svg>
    {tip && <div className={`chart-tooltip${above ? ' is-above' : ''}`} style={{ left: tipLeft, top: tipTop, width: TIP_W }} aria-hidden="true">
      <div className="chart-tooltip-title">{tip.split.label}</div>
      <div className="chart-tooltip-row is-scratch"><i className="key-bar"/><strong className="num">{percent(tip.before.accuracy)}</strong><span>{scratch.label}</span></div>
      <div className="chart-tooltip-row is-pretrained"><i className="key-bar"/><strong className="num">{percent(tip.after.accuracy)}</strong><span>{pretrained.label}</span></div>
      <div className="chart-tooltip-row"><i/><strong className="num">{percent(tip.split.majorityBaseline)}</strong><span>always guessing “walking”</span></div>
      <div className="chart-tooltip-note">
        Macro F1: <span className="num">{f1(tip.before.macroF1)} → {f1(tip.after.macroF1)}</span> · <span className="num">{tip.split.samples.toLocaleString('en-US')}</span> samples
      </div>
    </div>}
  </div>
}
