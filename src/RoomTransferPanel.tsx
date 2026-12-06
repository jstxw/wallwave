import { ArrowDownToLine, ArrowUpRight, RotateCcw } from 'lucide-react'
import { linkSummary, type RoomReference } from './roomTransfer'
import type { PropagationResult } from './propagation'

export default function RoomTransfer({ reference, result, ready, onMove, onRestore, onExport }: {
  reference: RoomReference | null; result: PropagationResult; ready: boolean
  onMove: () => void; onRestore: () => void; onExport: () => void
}) {
  const source = reference ? linkSummary(reference.result) : null
  const target = ready ? linkSummary(result) : null
  const comparable = reference?.result.backend === result.backend
  const value = (n: number | null | undefined, unit: string) => n == null ? '—' : `${n.toFixed(1)} ${unit}`
  return <section className="control-section room-transfer">
    <div className="section-title"><span>04</span><h3>Room transfer</h3><span className="tag">GENERALIZATION</span></div>
    <p className="field-note">Keep a source-room reference, then move every object into a new layout with a wider, thicker wall. Same devices, frequency and gesture pose.</p>
    <button className="transfer-button" disabled={!ready} onClick={onMove}><ArrowUpRight size={15}/>{reference ? 'Capture & move again' : 'Move to new space'}</button>
    <div className="transfer-workflow"><span>Source room</span><b>→</b><span>Keep old model</span><b>→</b><span>New room</span></div>
    <p className="model-not-run"><strong>Older model: not loaded</strong> Generalization is not evaluated. A trained model would keep its weights fixed and be tested on labeled data from the new room.</p>
    {reference && <>
      <div className="reference-badge">Source reference saved · {reference.result.backend}</div>
      {comparable ? <table className="transfer-table"><caption>Propagation comparison — not model accuracy</caption><thead><tr><th>Radio link</th><th>Source</th><th>Live setup</th></tr></thead><tbody>
        <tr><td>Paths displayed</td><td>{source?.pathCount}</td><td>{target?.pathCount ?? '…'}</td></tr>
        <tr><td>Earliest delay</td><td>{value(source?.earliestDelayNs, 'ns')}</td><td>{value(target?.earliestDelayNs, 'ns')}</td></tr>
        {result.backend === 'Sionna RT' && <tr><td>Strongest path</td><td>{value(source?.strongestGainDb, 'dB')}</td><td>{value(target?.strongestGainDb, 'dB')}</td></tr>}
      </tbody></table> : <p className="field-note">Backend changed. Switch back to {reference.result.backend} for a comparable result.</p>}
      <p className="field-note">Virtual probe links excluded. A changed signal does not establish whether an older classifier generalizes.</p>
      <div className="transfer-actions"><button onClick={onRestore}><RotateCcw size={12}/>Restore source</button><button disabled={!ready || !comparable} onClick={onExport}><ArrowDownToLine size={12}/>Export comparison</button></div>
    </>}
  </section>
}
