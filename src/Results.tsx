import { useEffect, useState } from 'react'
import InfoTip from './ui/InfoTip'
import Surface from './ui/Surface'
import AccuracyChart from './charts/AccuracyChart'
import ActivityTable from './charts/ActivityTable'
import Legend from './charts/Legend'
import PretrainChart from './charts/PretrainChart'
import TrainingChart from './charts/TrainingChart'
import { percent, type Benchmark, type ModelId, type ModelRun } from './charts/types'
import './results.css'

const modelLegend = (scratch: ModelRun, pretrained: ModelRun) => [
  { label: scratch.label, detail: `${scratch.labeledEpochs} labeled epochs`, className: 'is-scratch' },
  { label: pretrained.label, detail: `${pretrained.pretrainingEpochs} unlabeled + ${pretrained.labeledEpochs} labeled epochs`, className: 'is-pretrained' },
]

export default function Results() {
  const [result, setResult] = useState<Benchmark | null>(null)
  const [error, setError] = useState(false)
  const [matrixModel, setMatrixModel] = useState<ModelId>('scratch')
  const [matrixSplit, setMatrixSplit] = useState('test')

  useEffect(() => {
    let live = true
    fetch('/results/benchmark.json')
      .then(r => { if (!r.ok) throw Error('Results unavailable'); return r.json() })
      .then((data: Benchmark) => {
        const { scratch, pretrained } = data.runs ?? {}
        if (data.status !== 'imported' || !scratch?.splits?.length || !pretrained?.splits?.length || !pretrained.pretraining) throw Error('No imported runs')
        if (live) setResult(data)
      })
      .catch(() => { if (live) setError(true) })
    return () => { live = false }
  }, [])

  const scratch = result?.runs.scratch
  const pretrained = result?.runs.pretrained
  const matrixRun = result?.runs[matrixModel]
  const shown = matrixRun?.splits.find(s => s.id === matrixSplit) ?? matrixRun?.splits[0]
  const bestOf = (run: ModelRun) => run.history[run.bestEpoch - 1]

  return <section className="results" aria-labelledby="results-title">
    <div className="results-inner">
      <header className="results-head tip-anchor">
        <div className="results-titlebar">
          <h1 id="results-title">Results</h1>
          {result && <InfoTip label="About these numbers" placement="below">
            <span className="tip-line">Data: CSI-Bench. Model: the same transformer, trained from scratch or pretrained first.</span>
            {result.notes.map(note => <span key={note} className="tip-line">{note}</span>)}
          </InfoTip>}
        </div>
        <p className="results-lead">A model trained on Wi-Fi signals to recognise five activities, with and without pretraining, tested in conditions it has and hasn't seen.</p>
      </header>

      {!result || !scratch || !pretrained
        ? <p className="results-status" role="status">{error ? 'The results could not be loaded.' : 'Loading results…'}</p>
        : <>
          <Surface className="results-card">
            <div className="results-card-head tip-anchor">
              <div className="results-titlebar">
                <h2>Accuracy</h2>
                <InfoTip label="About accuracy" placement="below">
                  <span className="tip-line">Share of test samples labelled correctly. Walking is about half of every test set, so always answering “walking” already scores about 51%.</span>
                  <span className="tip-line">Macro F1 weighs the five activities equally. With pretraining it rose slightly in all three new conditions and dipped in seen ones (hover a row).</span>
                </InfoTip>
              </div>
              <p>Pretraining made small, mixed changes. New conditions stay near or below always guessing “walking”.</p>
            </div>
            <Legend mark="bar" items={modelLegend(scratch, pretrained)}/>
            <AccuracyChart scratch={scratch} pretrained={pretrained}/>
          </Surface>

          <Surface className="results-card">
            <div className="results-card-head tip-anchor">
              <div className="results-titlebar">
                <h2>By activity</h2>
                <InfoTip label="About the activity numbers" placement="below">
                  Share of each activity's test samples labelled correctly, from scratch → pretrained. Hover a cell for the counts.
                </InfoTip>
              </div>
              <p>Pretraining shifted which activities it recognises: “Sitting, breathing” rose everywhere, jumping fell.</p>
            </div>
            <Legend mark="bar" items={modelLegend(scratch, pretrained).map(({ label, className }) => ({ label, className }))}/>
            <ActivityTable scratch={scratch} pretrained={pretrained}/>
          </Surface>

          <Surface className="results-card">
            <div className="results-card-head tip-anchor">
              <div className="results-titlebar">
                <h2>Training</h2>
                <InfoTip label="About training" placement="below">
                  <span className="tip-line">From scratch was still improving when it stopped after {scratch.labeledEpochs} epochs, so longer training would likely help.</span>
                  <span className="tip-line">Validation data comes from the same rooms as training, so it can't show the drop in new rooms.</span>
                  <span className="tip-line">Best checkpoints: epoch {scratch.bestEpoch} from scratch ({percent(bestOf(scratch).valAccuracy)}), epoch {pretrained.bestEpoch} pretrained ({percent(bestOf(pretrained).valAccuracy)}).</span>
                </InfoTip>
              </div>
              <p>The pretrained model reached the same validation accuracy with fewer labeled epochs.</p>
            </div>
            <TrainingChart runs={[scratch, pretrained]}/>

            <div className="results-subhead tip-anchor">
              <div className="results-titlebar">
                <h3>Pretraining, without labels</h3>
                <InfoTip label="About pretraining" placement="below">
                  <span className="tip-line">Each window is cut into spans of {pretrained.pretraining!.span} time steps; half are hidden, and the model learns to rebuild them from the rest.</span>
                  <span className="tip-line">It levelled off by epoch 8–10, so more epochs on the same {pretrained.pretraining!.windows.toLocaleString('en-US')} windows would likely not help much.</span>
                </InfoTip>
              </div>
              <p>Error when rebuilding hidden parts of the signal, far below guessing zeros.</p>
            </div>
            <PretrainChart pretraining={pretrained.pretraining!}/>
          </Surface>

          <Surface className="results-card results-details-card"><details className="results-details">
            <summary>Confusion matrices</summary>
            <div className="results-details-body">
              <p>Rows are the true activity, columns are what the model guessed.</p>
              <div className="results-fields">
                <div className="results-field">
                  <label htmlFor="matrix-model">Model</label>
                  <span className="results-select">
                    <select id="matrix-model" value={matrixModel} onChange={e => setMatrixModel(e.target.value as ModelId)}>
                      {[scratch, pretrained].map(r => <option key={r.id} value={r.id}>{r.label}</option>)}
                    </select>
                  </span>
                </div>
                <div className="results-field">
                  <label htmlFor="matrix-condition">Condition</label>
                  <span className="results-select">
                    <select id="matrix-condition" value={shown?.id} onChange={e => setMatrixSplit(e.target.value)}>
                      {scratch.splits.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
                    </select>
                  </span>
                </div>
              </div>
              {shown && matrixRun && <div className="results-matrix">
                <img src={shown.confusionMatrix} width={1000} height={800} loading="lazy"
                  alt={`Confusion matrix, ${matrixRun.label.toLowerCase()} model, ${shown.label.toLowerCase()}: true activity in rows, predicted activity in columns.`}/>
              </div>}
            </div>
          </details></Surface>
        </>}

      <p className="results-next"><strong>Next:</strong> more seeds and much more unlabeled Wi-Fi data.</p>
    </div>
  </section>
}
