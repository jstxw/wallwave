import { useEffect, useState } from 'react'
import InfoTip from './ui/InfoTip'
import Surface from './ui/Surface'
import AccuracyChart from './charts/AccuracyChart'
import ActivityTable from './charts/ActivityTable'
import TrainingChart from './charts/TrainingChart'
import { percent, type Benchmark } from './charts/types'
import './results.css'

export default function Results() {
  const [result, setResult] = useState<Benchmark | null>(null)
  const [error, setError] = useState(false)
  const [matrix, setMatrix] = useState('test')

  useEffect(() => {
    let live = true
    fetch('/results/benchmark.json')
      .then(r => { if (!r.ok) throw Error('Results unavailable'); return r.json() })
      .then((data: Benchmark) => {
        if (data.status !== 'imported' || !data.splits?.length || !data.history?.length) throw Error('No imported run')
        if (live) setResult(data)
      })
      .catch(() => { if (live) setError(true) })
    return () => { live = false }
  }, [])

  const shown = result?.splits.find(s => s.id === matrix) ?? result?.splits[0]
  const newRooms = result?.splits.find(s => s.id === 'test_cross_env')
  const sitting = newRooms?.activities.find(a => a.id === 'seated-breathing')
  const best = result?.history.find(h => h.epoch === result.bestEpoch)

  return <section className="results" aria-labelledby="results-title">
    <div className="results-inner">
      <header className="results-head tip-anchor">
        <div className="results-titlebar">
          <h1 id="results-title">Results</h1>
          {result && <InfoTip label="About these numbers" placement="below">
            <span className="tip-line">Data: CSI-Bench. Model: a transformer trained from scratch.</span>
            {result.notes.map(note => <span key={note} className="tip-line">{note}</span>)}
          </InfoTip>}
        </div>
        <p className="results-lead">A model trained on Wi-Fi signals to recognise five activities, tested in conditions it has and hasn't seen.</p>
      </header>

      {!result ? <p className="results-status" role="status">{error ? 'The results could not be loaded.' : 'Loading results…'}</p> : <>
        <Surface className="results-card">
          <div className="results-card-head tip-anchor">
            <div className="results-titlebar">
              <h2>Accuracy</h2>
              <InfoTip label="About accuracy" placement="below">
                Share of test samples labelled correctly. Walking is about half of every test set, so always
                answering “walking” already scores about 51%.
              </InfoTip>
            </div>
            <p>Strong in conditions it has seen. In new ones, worse than always guessing “walking”.</p>
          </div>
          <AccuracyChart splits={result.splits}/>
        </Surface>

        <Surface className="results-card">
          <div className="results-card-head tip-anchor">
            <div className="results-titlebar">
              <h2>By activity</h2>
              <InfoTip label="About the activity numbers" placement="below">
                Share of each activity's test samples the model labelled correctly. Hover a number for the count.
              </InfoTip>
            </div>
            {sitting && <p>
              In new rooms, “{sitting.label}” is recognised <span className="num">{Math.round(sitting.recall * 100)}%</span> of
              the time (<span className="num">{sitting.correct}</span> of <span className="num">{sitting.support}</span>).
            </p>}
          </div>
          <ActivityTable splits={result.splits}/>
        </Surface>

        <Surface className="results-card">
          <div className="results-card-head tip-anchor">
            <div className="results-titlebar">
              <h2>Training</h2>
              <InfoTip label="About training" placement="below">
                <span className="tip-line">It was still improving when training stopped after {result.run.epochs} epochs, so longer training would likely help.</span>
                <span className="tip-line">Validation data comes from the same rooms as training, so it can't show the drop in new rooms.</span>
                {best && <span className="tip-line">Best checkpoint: epoch {best.epoch} ({percent(best.valAccuracy)} validation).</span>}
              </InfoTip>
            </div>
            <p>Accuracy after each pass through the training data.</p>
          </div>
          <TrainingChart history={result.history}/>
        </Surface>

        <Surface className="results-card results-details-card"><details className="results-details">
          <summary>Confusion matrices</summary>
          <div className="results-details-body">
            <p>Rows are the true activity, columns are what the model guessed.</p>
            <div className="results-field">
              <label htmlFor="confusion-matrix">Confusion matrix</label>
              <span className="results-select">
                <select id="confusion-matrix" value={shown?.id} onChange={e => setMatrix(e.target.value)}>
                  {result.splits.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
              </span>
            </div>
            {shown && <div className="results-matrix">
              <img src={shown.confusionMatrix} width={1000} height={800} loading="lazy"
                alt={`Confusion matrix for ${shown.label.toLowerCase()}: true activity in rows, predicted activity in columns.`}/>
            </div>}
          </div>
        </details></Surface>
      </>}

      <p className="results-next"><strong>Next:</strong> the same model, first pretrained on unlabeled Wi-Fi data. Training now.</p>
    </div>
  </section>
}
