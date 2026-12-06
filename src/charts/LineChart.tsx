import { useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { useWidth } from './useWidth'

export type LinePoint = { x: number; y: number }
export type LineSeries = { id: string; label: string; className: string; points: LinePoint[] }

const M = { top: 14, right: 12, bottom: 44, left: 44 }

/**
 * A small line chart on one y-axis: 2px lines, recessive solid gridlines, an optional labelled
 * horizontal reference line, a crosshair readout (pointer or arrow keys) and a hidden table view.
 */
export default function LineChart({ series, xMin, xMax, xTicks, xTitle, yMax, yTicks, yFormat, valueFormat,
  reference, height, ariaLabel, tooltipTitle, tooltipNote, tableCaption, xName }: {
  series: LineSeries[]
  xMin: number
  xMax: number
  xTicks: number[]
  xTitle: string
  yMax: number
  yTicks: number[]
  yFormat: (v: number) => string
  valueFormat: (v: number) => string
  reference?: { value: number; label: string }
  height: number
  ariaLabel: string
  tooltipTitle: (x: number) => string
  tooltipNote?: (x: number) => ReactNode
  tableCaption: string
  xName: string
}) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [active, setActive] = useState<number | null>(null)
  const plotW = Math.max(40, width - M.left - M.right)
  const plotH = height - M.top - M.bottom
  const x = (v: number) => M.left + ((v - xMin) / (xMax - xMin)) * plotW
  const y = (v: number) => M.top + (1 - v / yMax) * plotH
  const path = (points: LinePoint[]) => points.map((p, i) => `${i ? 'L' : 'M'}${x(p.x).toFixed(1)},${y(p.y).toFixed(1)}`).join('')
  const xs = [...new Set(series.flatMap(s => s.points.map(p => p.x)))].sort((a, b) => a - b)
  const valueAt = (s: LineSeries, at: number) => s.points.find(p => p.x === at)?.y

  const nearest = (clientX: number, el: Element) => {
    const v = xMin + ((clientX - el.getBoundingClientRect().left - M.left) / plotW) * (xMax - xMin)
    return xs.reduce((best, cur) => Math.abs(cur - v) < Math.abs(best - v) ? cur : best, xs[0])
  }
  const onMove = (e: PointerEvent<HTMLDivElement>) => setActive(nearest(e.clientX, e.currentTarget))
  const step = (d: number) => setActive(a => {
    const i = a === null ? xs.length - 1 : xs.indexOf(a)
    return xs[Math.min(xs.length - 1, Math.max(0, i + d))]
  })
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); step(1) }
    if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1) }
    if (e.key === 'Home') { e.preventDefault(); setActive(xs[0]) }
    if (e.key === 'End') { e.preventDefault(); setActive(xs[xs.length - 1]) }
    if (e.key === 'Escape') setActive(null)
  }
  const tipW = 176
  const tipLeft = active === null ? 0 : (x(active) + 12 + tipW > width ? x(active) - 12 - tipW : x(active) + 12)
  const refLabelY = reference ? y(reference.value) - 7 : 0

  return <div className="chart line-chart">
    <div className="chart-plot" ref={ref} tabIndex={0} onPointerMove={onMove} onPointerLeave={() => setActive(null)}
      onKeyDown={onKey} onFocus={() => setActive(a => a ?? xs[xs.length - 1])} onBlur={() => setActive(null)}>
      <svg width={width} height={height} role="img" aria-label={ariaLabel}>
        {yTicks.map(v => <g key={v}>
          <line className={v === 0 ? 'chart-axis' : 'chart-grid'} x1={M.left} x2={M.left + plotW} y1={y(v)} y2={y(v)}/>
          <text className="chart-tick num" x={M.left - 8} y={y(v)} textAnchor="end" dominantBaseline="central">{yFormat(v)}</text>
        </g>)}
        {xTicks.map(t => <text key={t} className="chart-tick num" x={x(t)} y={M.top + plotH + 18} textAnchor="middle">{t}</text>)}
        <text className="chart-axis-title" x={M.left + plotW / 2} y={height - 4} textAnchor="middle">{xTitle}</text>
        {reference && <g>
          <line className="chart-ref" x1={M.left} x2={M.left + plotW} y1={y(reference.value)} y2={y(reference.value)}/>
          <text className="chart-ref-label" x={M.left + plotW} y={refLabelY} textAnchor="end">{reference.label}</text>
        </g>}
        {series.map(s => <path key={s.id} className={`chart-line ${s.className}`} d={path(s.points)}/>)}
        {active !== null && <g>
          <line className="chart-crosshair" x1={x(active)} x2={x(active)} y1={M.top} y2={M.top + plotH}/>
          {series.map(s => {
            const v = valueAt(s, active)
            return v === undefined ? null : <circle key={s.id} className={`chart-dot ${s.className}`} cx={x(active)} cy={y(v)} r={4}/>
          })}
        </g>}
      </svg>
      {active !== null && <div className="chart-tooltip" style={{ left: Math.max(0, tipLeft), top: M.top, width: tipW }} aria-hidden="true">
        <div className="chart-tooltip-title">{tooltipTitle(active)}</div>
        {series.map(s => {
          const v = valueAt(s, active)
          return <div key={s.id} className={`chart-tooltip-row ${s.className}`}>
            <i className="key-line"/><strong className="num">{v === undefined ? '–' : valueFormat(v)}</strong><span>{s.label}</span>
          </div>
        })}
        {tooltipNote && <div className="chart-tooltip-note">{tooltipNote(active)}</div>}
      </div>}
    </div>
    {/* Table view for screen readers; the wrapper (not the table, which ignores width) clips it to 1px. */}
    <div className="sr-only"><table>
      <caption>{tableCaption}</caption>
      <thead><tr><th scope="col">{xName}</th>{series.map(s => <th key={s.id} scope="col">{s.label}</th>)}</tr></thead>
      <tbody>{xs.map(at => <tr key={at} className="num"><th scope="row">{at}</th>
        {series.map(s => { const v = valueAt(s, at); return <td key={s.id}>{v === undefined ? '–' : valueFormat(v)}</td> })}
      </tr>)}</tbody>
    </table></div>
  </div>
}
