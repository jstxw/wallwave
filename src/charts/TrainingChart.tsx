import Legend from './Legend'
import LineChart from './LineChart'
import { percent, type ModelRun } from './types'

const SERIES_CLASS = { scratch: 'is-scratch', pretrained: 'is-pretrained' } as const

/** Validation accuracy after each labeled epoch, for both models (the pretrained one has 20, from scratch 30). */
export default function TrainingChart({ runs }: { runs: ModelRun[] }) {
  const last = Math.max(...runs.map(r => r.history.length))
  const series = runs.map(r => ({
    id: r.id, label: r.label, className: SERIES_CLASS[r.id],
    points: r.history.map(h => ({ x: h.epoch, y: h.valAccuracy })),
  }))
  const summary = 'Validation accuracy after each labeled epoch. '
    + runs.map(r => {
      const best = r.history[r.bestEpoch - 1]
      return `${r.label}: ${r.history.length} labeled epochs, best ${percent(best.valAccuracy)} at epoch ${r.bestEpoch}`
    }).join('. ') + '.'
  return <div className="training-chart">
    <Legend mark="line" items={runs.map(r => ({ label: r.label, className: SERIES_CLASS[r.id] }))}/>
    <LineChart series={series} xMin={1} xMax={last} xTicks={[1, 10, 20, last]} xTitle="Labeled epochs"
      yMax={1} yTicks={[0, 0.5, 1]} yFormat={v => `${v * 100}%`} valueFormat={v => percent(v)}
      height={220} ariaLabel={summary} tooltipTitle={x => `Labeled epoch ${x}`}
      tableCaption="Validation accuracy after each labeled epoch" xName="Labeled epoch"/>
  </div>
}
