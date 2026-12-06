import { memo } from 'react'
import { Button, Select } from 'glisse'
import { ArrowDownToLine, RotateCw } from 'lucide-react'
import InfoTip from '../ui/InfoTip'
import type { PropagationResult } from '../propagation'
import type { RTSettings } from '../sionna'
import { Spec, SwitchRow } from './fields'

type Status = 'loading' | 'ready' | 'error'

const materials = (['plasterboard', 'concrete', 'glass', 'wood'] as const).map(m => ({ value: m, label: m.charAt(0).toUpperCase() + m.slice(1) }))
const depths = [0, 1, 2, 3, 4, 5].map(n => ({ value: String(n), label: String(n) }))
const samples = [1000, 10000, 100000].map(n => ({ value: String(n), label: n.toLocaleString('en-US') }))

function shortError(error?: string) {
  if (!error) return 'Something went wrong. Retry.'
  if (error.startsWith('Cannot reach')) return 'Cannot reach the Sionna service on port 8000. Start it (see README), then retry.'
  if (error.startsWith('The solve timed out')) return 'Timed out. Try fewer interactions or samples.'
  return error
}

function statusText(status: Status, result: PropagationResult, error?: string) {
  if (status === 'loading') return 'Calculating paths… the first run can take a minute.'
  if (status === 'error') return shortError(error)
  const total = result.totalPaths ?? result.paths.length, shown = result.paths.length
  if (total === 0) return '0 paths found. Try other settings.'
  return `${total} ${total === 1 ? 'path' : 'paths'} found${shown < total ? `, showing ${shown}` : ''}.`
}

/** Status line plus the collapsed "Advanced" settings for the optional Sionna service. */
function SionnaSettings({ frequencyGHz, setFrequency, settings, setSettings, status, error, result, onRetry, onExportPaths }: {
  frequencyGHz: number; setFrequency: (ghz: number) => void
  settings: RTSettings; setSettings: (update: (s: RTSettings) => RTSettings) => void
  status: Status; error?: string; result: PropagationResult
  onRetry: () => void; onExportPaths: () => void
}) {
  const ready = status === 'ready'
  const toRx = result.paths.filter(p => p.targetId === 'rx').length
  const toProbes = result.paths.filter(p => p.targetId?.startsWith('probe-')).length
  const through = result.paths.filter(p => p.kind === 'transmitted').length
  return <div className="sionna">
    <div className={`rt-status ${status}`}>
      <span className="rt-dot" aria-hidden/>
      <p role="status">{statusText(status, result, error)}</p>
    </div>
    <div className="action-row">
      <Spec><Button size="sm" icon={<RotateCw/>} onClick={onRetry} disabled={status === 'loading'}>Retry</Button></Spec>
      {ready && <Spec><Button size="sm" icon={<ArrowDownToLine/>} onClick={onExportPaths}>Export ray paths</Button></Spec>}
    </div>
    <details className="advanced">
      <summary>Advanced</summary>
      <div className="advanced-body">
        <label className="field-row">
          <span>Frequency</span>
          <span className="unit-input"><input aria-label="Frequency GHz" type="number" min="1" max="100" step="0.1" value={frequencyGHz}
            onChange={e => { const n = e.target.valueAsNumber; if (Number.isFinite(n) && n >= 1 && n <= 100) setFrequency(n) }}/><em>GHz</em></span>
        </label>
        <label className="field-row">
          <span>Wall material</span>
          <Spec fill><Select size="sm" items={materials} value={settings.wallMaterial} onValueChange={value => setSettings(s => ({ ...s, wallMaterial: value as RTSettings['wallMaterial'] }))}/></Spec>
        </label>
        <label className="field-row">
          <span>Max interactions</span>
          <Spec fill><Select size="sm" items={depths} value={String(settings.maxDepth)} onValueChange={value => setSettings(s => ({ ...s, maxDepth: Number(value) }))}/></Spec>
        </label>
        <label className="field-row">
          <span>Samples</span>
          <Spec fill><Select size="sm" aria-label="Samples per source" items={samples} value={String(settings.samplesPerSource)} onValueChange={value => setSettings(s => ({ ...s, samplesPerSource: Number(value) }))}/></Spec>
        </label>
        <SwitchRow label="Pass through walls" checked={settings.refraction} onChange={refraction => setSettings(s => ({ ...s, refraction }))}/>
        <SwitchRow label="Field probes" checked={settings.fieldProbes ?? true} onChange={fieldProbes => setSettings(s => ({ ...s, fieldProbes }))}>
          <InfoTip label="What are probes?" placement="left">Nine extra listening points behind the wall show where the signal reaches. The radios don’t move, and these aren’t echoes from the person.</InfoTip>
        </SwitchRow>
        {!settings.refraction && <p className="hint">Pass-through is off, so no path crosses the wall.</p>}
        {ready && result.probes && <p className="hint" data-testid="path-destinations">{toRx} to the receiver · {toProbes} to probes · {through} through walls</p>}
        <div className="advanced-foot">
          {ready && result.metadata && <p className="hint">Solved in {(result.metadata.elapsedMs / 1000).toFixed(1)} s · v{result.metadata.version}</p>}
          <InfoTip label="Solver details" placement="left">Walls and floor only; the person and gestures aren’t modelled. 1×1 isotropic antennas, vertical polarisation, seed 42. Up to 64 paths are shown. If nothing is found, no sketch paths are drawn instead.</InfoTip>
        </div>
      </div>
    </details>
  </div>
}

export default memo(SionnaSettings)
