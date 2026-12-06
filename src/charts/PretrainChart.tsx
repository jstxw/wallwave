import LineChart from './LineChart'
import type { Pretraining } from './types'

const error = (v: number) => v.toFixed(3)

/** Masked pretraining: validation error on the hidden parts of each window, against predicting zeros. */
export default function PretrainChart({ pretraining }: { pretraining: Pretraining }) {
  const { history, predictZeros } = pretraining
  const first = history[0], last = history[history.length - 1]
  const summary = `Error rebuilding hidden parts of held-out signals during ${history.length} pretraining epochs: `
    + `${error(first.valError)} after epoch 1, ${error(last.valError)} at the end. Predicting zeros scores ${error(predictZeros)}.`
  return <div className="pretrain-chart">
    <LineChart series={[{ id: 'val', label: 'Validation', className: 'is-pretrained', points: history.map(h => ({ x: h.epoch, y: h.valError })) }]}
      xMin={1} xMax={last.epoch} xTicks={[1, 5, last.epoch]} xTitle="Pretraining epochs (no labels)"
      yMax={0.6} yTicks={[0, 0.2, 0.4]} yFormat={v => (v === 0 ? '0' : v.toFixed(1))} valueFormat={error}
      reference={{ value: predictZeros, label: `Guessing zeros ${error(predictZeros)}` }}
      height={170} ariaLabel={summary} tooltipTitle={x => `Pretraining epoch ${x}`}
      tooltipNote={x => <>Training <span className="num">{error(history[x - 1].trainError)}</span></>}
      tableCaption="Validation error on the hidden parts, per pretraining epoch" xName="Pretraining epoch"/>
  </div>
}
