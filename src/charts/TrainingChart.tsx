import { useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useWidth } from './useWidth'
import { percent, type EpochResult } from './types'

const HEIGHT = 220
const M = { top: 12, right: 12, bottom: 44, left: 44 }

const SERIES = [
  { key: 'trainAccuracy', label: 'Training', className: 'is-training' },
  { key: 'valAccuracy', label: 'Validation', className: 'is-validation' },
] as const

/** Training vs validation accuracy per epoch: a two-line chart with a crosshair readout. */
export default function TrainingChart({ history }: { history: EpochResult[] }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [active, setActive] = useState<number | null>(null)
  const first = history[0].epoch
  const last = history[history.length - 1].epoch
  const plotW = Math.max(40, width - M.left - M.right)
  const plotH = HEIGHT - M.top - M.bottom
  const x = (epoch: number) => M.left + ((epoch - first) / (last - first)) * plotW
  const y = (v: number) => M.top + (1 - v) * plotH
  const line = (key: (typeof SERIES)[number]['key']) =>
    history.map((h, i) => `${i ? 'L' : 'M'}${x(h.epoch).toFixed(1)},${y(h[key]).toFixed(1)}`).join('')
  const ticksX = [first, 10, 20, last].filter((t, i, a) => t >= first && t <= last && a.indexOf(t) === i)
  const end = history[history.length - 1]
  const summary = `Training and validation accuracy over ${history.length} epochs. Both climb together and end at `
    + `${percent(end.trainAccuracy)} (training) and ${percent(end.valAccuracy)} (validation) at epoch ${last}, still rising.`

  const nearest = (clientX: number, el: Element) => {
    const px = clientX - el.getBoundingClientRect().left
    const epoch = Math.round(first + ((px - M.left) / plotW) * (last - first))
    return Math.min(history.length - 1, Math.max(0, epoch - first))
  }
  const onMove = (e: PointerEvent<HTMLDivElement>) => setActive(nearest(e.clientX, e.currentTarget))
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); setActive(a => Math.min(history.length - 1, (a ?? history.length - 1) + 1)) }
    if (e.key === 'ArrowLeft') { e.preventDefault(); setActive(a => Math.max(0, (a ?? history.length - 1) - 1)) }
    if (e.key === 'Home') { e.preventDefault(); setActive(0) }
    if (e.key === 'End') { e.preventDefault(); setActive(history.length - 1) }
    if (e.key === 'Escape') setActive(null)
  }
  const point = active === null ? null : history[active]
  const tipW = 168
  const tipLeft = point ? (x(point.epoch) + 12 + tipW > width ? x(point.epoch) - 12 - tipW : x(point.epoch) + 12) : 0

  return <div className="chart training-chart">
    <div className="chart-legend" aria-hidden="true">
      {SERIES.map(s => <span key={s.key} className={`chart-legend-item ${s.className}`}><i/>{s.label}</span>)}
    </div>
    <div className="chart-plot" ref={ref} tabIndex={0} onPointerMove={onMove} onPointerLeave={() => setActive(null)}
      onKeyDown={onKey} onFocus={() => setActive(a => a ?? history.length - 1)} onBlur={() => setActive(null)}>
      <svg width={width} height={HEIGHT} role="img" aria-label={summary}>
        {[0, 0.5, 1].map(v => <g key={v}>
          <line className={v === 0 ? 'chart-axis' : 'chart-grid'} x1={M.left} x2={M.left + plotW} y1={y(v)} y2={y(v)}/>
          <text className="chart-tick num" x={M.left - 8} y={y(v)} textAnchor="end" dominantBaseline="central">{v * 100}%</text>
        </g>)}
        {ticksX.map(t => <text key={t} className="chart-tick num" x={x(t)} y={M.top + plotH + 18} textAnchor="middle">{t}</text>)}
        <text className="chart-axis-title" x={M.left + plotW / 2} y={HEIGHT - 4} textAnchor="middle">Epoch (one pass through the training data)</text>
        {SERIES.map(s => <path key={s.key} className={`chart-line ${s.className}`} d={line(s.key)}/>)}
        {point && <g>
          <line className="chart-crosshair" x1={x(point.epoch)} x2={x(point.epoch)} y1={M.top} y2={M.top + plotH}/>
          {SERIES.map(s => <circle key={s.key} className={`chart-dot ${s.className}`} cx={x(point.epoch)} cy={y(point[s.key])} r={4}/>)}
        </g>}
      </svg>
      {point && <div className="chart-tooltip" style={{ left: Math.max(0, tipLeft), top: M.top, width: tipW }} aria-hidden="true">
        <div className="chart-tooltip-note">Epoch <span className="num">{point.epoch}</span></div>
        {[...SERIES].reverse().map(s => <div key={s.key} className={`chart-tooltip-row ${s.className}`}>
          <i/><strong className="num">{percent(point[s.key])}</strong><span>{s.label}</span>
        </div>)}
      </div>}
    </div>
    <table className="sr-only">
      <caption>Accuracy after each epoch</caption>
      <thead><tr><th scope="col">Epoch</th><th scope="col">Training</th><th scope="col">Validation</th></tr></thead>
      <tbody>{history.map(h => <tr key={h.epoch} className="num"><th scope="row">{h.epoch}</th><td>{percent(h.trainAccuracy)}</td><td>{percent(h.valAccuracy)}</td></tr>)}</tbody>
    </table>
  </div>
}
