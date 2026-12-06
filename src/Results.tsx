import { useEffect, useState } from 'react'
import { CircleHelp, FlaskConical } from 'lucide-react'

type Split = { id: string; label: string; accuracy: number; macroF1: number; weightedF1: number; majorityBaseline: number; samples: number; confusionMatrix: string }
type Benchmark = { status: string; dataset: string; model: string; provenance: string; bestEpoch: number; splits: Split[]; scope: string; caveats: string[] }
const percent = (value: number) => `${(value * 100).toFixed(1)}%`

export default function Results() {
  const [result, setResult] = useState<Benchmark | null>(null)
  const [error, setError] = useState(false)
  const [selected, setSelected] = useState('test_cross_env')
  useEffect(() => { fetch('/results/benchmark.json').then(r => { if (!r.ok) throw Error('Results unavailable'); return r.json() }).then(data => { if (data.status !== 'imported' || !data.splits?.length) throw Error('No imported run'); setResult(data) }).catch(() => setError(true)) }, [])
  const split = result?.splits.find(s => s.id === selected)
  return <section className="results-page">
    <div className="eyebrow">EXPERIMENT REGISTER / 001</div><h1>Learning works. Transfer is the risk.</h1>
    <p className="results-intro">The 3D view explains the sensing setup. This separate Kaggle experiment tests whether activity recognition transfers across environments, devices and people.</p>
    {!result ? <div className="result-card" role="status">{error ? 'Saved results could not be loaded. No metrics are available.' : 'Loading saved Kaggle results…'}</div> : <>
      <div className="result-card"><div className="result-heading"><FlaskConical size={25}/><div><h2>{result.dataset} · five-class activity recognition</h2><p>{result.model} · 30 epochs · seed 42 · best reported epoch {result.bestEpoch}</p></div><span className="status neutral">Saved Kaggle run</span></div>
        <p>{result.provenance}</p>
        <div className="benchmark-bars" role="img" aria-label="Accuracy comparison across four saved test splits">{result.splits.map(s => <div className="benchmark-bar" key={s.id}><span>{s.label}</span><div><i style={{ width: percent(s.accuracy) }}/></div><strong>{percent(s.accuracy)}</strong></div>)}</div>
        <div className="notice"><CircleHelp size={17}/><span>New-environment accuracy drops {((result.splits[0].accuracy - result.splits[1].accuracy) * 100).toFixed(1)} percentage points. All three transfer splits score below an always-walking baseline calculated from their class counts. Prioritize evaluation and transfer before adding product features.</span></div>
        <div className="benchmark-table-wrap"><table className="benchmark-table"><caption>Saved test metrics · F1 scores shown as percentages</caption><thead><tr><th>Split</th><th>Accuracy</th><th>Macro-F1</th><th>Weighted F1</th><th>Always walking</th><th>Samples</th></tr></thead><tbody>{result.splits.map(s => <tr key={s.id}><th scope="row">{s.label}</th><td>{percent(s.accuracy)}</td><td>{percent(s.macroF1)}</td><td>{percent(s.weightedF1)}</td><td>{percent(s.majorityBaseline)}</td><td>{s.samples.toLocaleString('en-US')}</td></tr>)}</tbody></table></div>
        <p>Walking accounts for about half the samples. Macro-F1 gives each activity equal weight; the original exported “f1_score” is weighted by class support. The always-walking baseline is a diagnostic computed from each report, not another trained model.</p>
        <div className="notice"><CircleHelp size={17}/><span>{result.scope}</span></div>
        <a className="artifact-link" href="/results/benchmark.json" download>Download metrics & provenance</a>
      </div>
      <div className="result-card"><h2>Training and errors</h2><p>Training improves over 30 epochs, but that does not establish transfer. The summary selects epoch 28; exported validation metrics appear to come from epoch 30.</p><img className="benchmark-image" src="/results/training_results.png" alt="Saved Kaggle training and validation loss and accuracy curves over 30 epochs"/>
        <label className="field-label" htmlFor="confusion-split">Inspect a saved confusion matrix</label><div className="select-wrap"><select id="confusion-split" value={selected} onChange={e => setSelected(e.target.value)}>{result.splits.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}</select></div>
        {split && <img className="benchmark-image confusion-image" src={split.confusionMatrix} alt={`${split.label} confusion matrix from the saved Kaggle run`}/>}
        <details className="benchmark-caveats"><summary>Evidence limits & reproducibility gaps</summary><ul>{result.caveats.map(c => <li key={c}>{c}</li>)}</ul></details>
      </div>
    </>}
    <div className="result-bottom"><h3>Why this MVP stack?</h3><p>React + Three.js make room geometry and radio placement interactive. A separate Kaggle notebook reuses the CSI-Bench supervised transformer runner to get an initial learning and transfer result quickly. The transformer is a sequence-model baseline, not evidence that it is the best architecture. Optional FastAPI + Sionna explores static propagation. Static result files keep the demo independent of GPU services, accounts and a database.</p><h3>What comes next, in order?</h3><ol><li>Audit split grouping and preprocessing; pin code, data and environment versions; align checkpoint and reports.</li><li>Compare a simple baseline and the transformer across several seeds using macro-F1 and held-out environments.</li><li>Test one transfer intervention with a matched baseline and a new untouched evaluation split. Consider normalization, augmentation, then pretraining if evidence supports it.</li><li>Validate actual through-wall hardware captures and latency before adding live inference or deployment.</li></ol></div>
  </section>
}
