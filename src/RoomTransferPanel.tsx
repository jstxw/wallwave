import { memo } from 'react'
import { Button } from 'glisse'
import { ArrowDownToLine, Shuffle, Undo2 } from 'lucide-react'
import InfoTip from './ui/InfoTip'
import { linkSummary, type RoomReference } from './roomTransfer'
import type { PropagationResult } from './propagation'
import { Fold, Spec } from './shell/fields'
import { modelNames } from './shell/labels'

/**
 * "New room": keep the first room as a reference, move every object into a new layout,
 * and compare the signal. No model is re-evaluated here.
 */
function RoomTransfer({ reference, backend, ready, inNewRoom, pathCount, earliestDelayNs, strongestGainDb, onMove, onRestore, onExport }: {
  reference: RoomReference | null
  /** The model that produced the live result. */
  backend: PropagationResult['backend']
  ready: boolean
  inNewRoom: boolean
  /** Live radio-link summary (see linkSummary). */
  pathCount: number; earliestDelayNs: number | null; strongestGainDb: number | null
  onMove: () => void; onRestore: () => void; onExport: () => void
}) {
  const first = reference ? linkSummary(reference.result) : null
  const comparable = reference?.result.backend === backend
  const value = (n: number | null | undefined, unit: string) => n == null ? '–' : `${n.toFixed(1)} ${unit}`
  return <Fold className="room-transfer" title="New room" value={reference ? (inNewRoom ? 'Comparing' : 'Saved') : undefined}>
    <div className="action-row">
      <Spec><Button size="sm" icon={<Shuffle/>} disabled={!ready} onClick={onMove}>{reference ? 'Try another room' : 'Try a new room'}</Button></Spec>
      <InfoTip label="About the new room" placement="left">
        Moves every object into a new layout with a bigger, thicker wall, and keeps the first room so you can compare the signal.
        It doesn’t re-test any trained model: a changed signal can’t tell you whether a model still works.
      </InfoTip>
    </div>
    {reference && <>
      {comparable
        ? <table className="compare">
          <caption className="visually-hidden">Signal in the first room and now</caption>
          <thead><tr><th scope="col"><span className="visually-hidden">Measure</span></th><th scope="col">First room</th><th scope="col">Now</th></tr></thead>
          <tbody>
            <tr><th scope="row">Paths</th><td className="num">{first?.pathCount}</td><td className="num">{ready ? pathCount : '…'}</td></tr>
            <tr><th scope="row">First arrival</th><td className="num">{value(first?.earliestDelayNs, 'ns')}</td><td className="num">{ready ? value(earliestDelayNs, 'ns') : '…'}</td></tr>
            {backend === 'Sionna RT' && <tr><th scope="row">Strongest</th><td className="num">{value(first?.strongestGainDb, 'dB')}</td><td className="num">{ready ? value(strongestGainDb, 'dB') : '…'}</td></tr>}
          </tbody>
        </table>
        : <p className="hint">Switch the signal model back to {modelNames[reference.result.backend]} to compare.</p>}
      <div className="action-row wrap">
        <Spec><Button size="sm" icon={<Undo2/>} onClick={onRestore}>Back to first room</Button></Spec>
        <Spec><Button size="sm" icon={<ArrowDownToLine/>} disabled={!ready || !comparable} onClick={onExport}>Export comparison</Button></Spec>
      </div>
    </>}
  </Fold>
}

export default memo(RoomTransfer)
