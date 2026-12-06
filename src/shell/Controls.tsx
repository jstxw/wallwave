import { memo, useRef } from 'react'
import { Button, Select } from 'glisse'
import { ArrowDownToLine, Move3D, RotateCcw } from 'lucide-react'
import Surface from '../ui/Surface'
import InfoTip from '../ui/InfoTip'
import RoomTransfer from '../RoomTransferPanel'
import { gestures, names, type Gesture, type ObjectId, type Preset, type SceneObject } from '../model'
import type { PropagationResult } from '../propagation'
import type { RoomReference } from '../roomTransfer'
import type { RTSettings } from '../sionna'
import type { BackendMode } from '../usePropagation'
import LayoutPicker, { LayoutPreview } from './LayoutPicker'
import SionnaSettings from './SionnaSettings'
import { Fold, Spec, SwitchRow } from './fields'
import { useWaveRipple } from './useWaveRipple'

const objectIds = Object.keys(names) as ObjectId[]
const gestureItems = Object.entries(gestures).map(([value, label]) => ({ value, label }))
const modelItems = [{ value: 'illustrative', label: 'Simple model' }, { value: 'sionna', label: 'Sionna ray tracing' }]

/** Stable callbacks from App (they read the latest state through refs). */
export interface ControlActions {
  pickLayout: (id: Exclude<Preset, 'new-space'>) => void
  setGesture: (gesture: Gesture) => void
  select: (id: ObjectId) => void
  setPosition: (axis: number, value: number) => void
  setRotation: (degrees: number) => void
  toggleDragging: () => void
  setWallVisible: (visible: boolean) => void
  setBackend: (backend: BackendMode) => void
  setRTSettings: (update: (s: RTSettings) => RTSettings) => void
  setFrequency: (ghz: number) => void
  retry: () => void
  exportPaths: () => void
  moveRoom: () => void
  restoreRoom: () => void
  exportComparison: () => void
  exportScene: () => void
  reset: () => void
}

export interface ControlsProps {
  /** Wide layout: the panel floats over the room, waves bounce off it and ripple its text. */
  floating: boolean
  preset: Preset; gesture: Gesture
  selected: ObjectId; object: SceneObject; wallVisible: boolean; dragging: boolean
  objectsOpen: boolean; onObjectsOpen: (open: boolean) => void
  backend: BackendMode; rtSettings: RTSettings; frequencyGHz: number
  status: 'loading' | 'ready' | 'error'; error?: string
  /** The live Sionna result when ready (stable between solves), else null. */
  sionnaResult: PropagationResult | null
  liveBackend: PropagationResult['backend']
  reference: RoomReference | null
  pathCount: number; earliestDelayNs: number | null; strongestGainDb: number | null
  actions: ControlActions
}

const EMPTY_RT: PropagationResult = { backend: 'Sionna RT', paths: [] }

/**
 * The floating controls. Memoised: an animation tick changes none of these props,
 * so only the time readout and the path card re-render while the gesture plays.
 */
function Controls(props: ControlsProps) {
  const { floating, preset, gesture, selected, object, wallVisible, dragging, objectsOpen, onObjectsOpen, backend, rtSettings, frequencyGHz, status, error, sionnaResult, liveBackend, reference, actions } = props
  const body = useRef<HTMLDivElement>(null)
  // Surface doesn't forward refs; the panel is the body's parent (set in the body's ref callback).
  const panel = useRef<HTMLElement | null>(null)
  useWaveRipple(panel, body, floating)

  return <Surface className="controls" role="complementary" aria-label="Controls" data-intro="" {...(floating ? { 'data-wave-reflector': '' } : {})}>
    <div className="controls-body" ref={el => { body.current = el; panel.current = el?.parentElement ?? null }} data-intro-ripple="">
      <div className="controls-scroll">
        <section className="section">
          <div className="section-head"><h2 className="section-title">Layout</h2><LayoutPreview preset={preset}/></div>
          <Spec><LayoutPicker preset={preset} onPick={actions.pickLayout}/></Spec>
        </section>

        <section className="section">
          <label htmlFor="gesture" className="section-title">Gesture</label>
          <Spec fill><Select id="gesture" size="md" items={gestureItems} value={gesture} onValueChange={value => actions.setGesture(value as Gesture)}/></Spec>
        </section>

        <div className="folds">
          <Fold title="Objects" value={names[selected]} open={objectsOpen} onToggle={onObjectsOpen}>
            <div className="object-picker">
              {objectIds.map(id => <Spec key={id} fill><Button size="sm" aria-label={`Select ${names[id]}`} aria-pressed={selected === id} tint={selected === id ? 'var(--accent)' : undefined} onClick={() => actions.select(id)}>
                <i className={`dot ${id}`} aria-hidden/>{names[id]}
              </Button></Spec>)}
            </div>
            <div className="field-group">
              <span className="caption">Position (m)</span>
              <div className="xyz">
                {['X', 'Y', 'Z'].map((axis, i) => <label key={axis} className="axis-input"><span aria-hidden>{axis}</span>
                  <input aria-label={`${names[selected]} ${axis} position`} type="number" step="0.1" min={i === 1 ? 0 : -12} max="12" value={Number(object.position[i].toFixed(2))} onChange={e => actions.setPosition(i, e.target.valueAsNumber)}/>
                </label>)}
              </div>
            </div>
            <div className="rotation-row">
              <label htmlFor="rotation" className="caption">Rotation</label>
              <span className="unit-input"><input id="rotation" type="number" step="5" min="-180" max="180" value={Math.round(object.rotation[1] * 180 / Math.PI)} onChange={e => actions.setRotation(e.target.valueAsNumber)}/><em>°</em></span>
              <Spec className="move-toggle"><Button size="sm" icon={<Move3D/>} aria-label="Toggle move gizmo" aria-pressed={dragging} tint={dragging ? 'var(--accent)' : undefined} title="Drag it with arrows in the room" onClick={actions.toggleDragging}>Move in 3D</Button></Spec>
            </div>
            {selected === 'wall' && object.segments?.length ? <p className="hint">L-shaped wall with a doorway</p> : null}
            <SwitchRow label="Show wall" checked={wallVisible} onChange={actions.setWallVisible}>
              <InfoTip label="About hiding the wall" placement="left">Hiding the wall only hides it. The signal still has to cross it.</InfoTip>
            </SwitchRow>
          </Fold>

          <RoomTransfer reference={reference} backend={liveBackend} ready={status === 'ready'} inNewRoom={preset === 'new-space'}
            pathCount={props.pathCount} earliestDelayNs={props.earliestDelayNs} strongestGainDb={props.strongestGainDb}
            onMove={actions.moveRoom} onRestore={actions.restoreRoom} onExport={actions.exportComparison}/>

          <Fold title="Signal model" value={backend === 'sionna' ? 'Sionna' : 'Simple'}>
            <div className="action-row">
              <Spec fill><Select aria-label="Signal model" size="sm" items={modelItems} value={backend} onValueChange={value => actions.setBackend(value as BackendMode)}/></Spec>
              <InfoTip label="About the models" placement="left">
                The simple model is a sketch: straight lines and a bounce off the hand, not measured data.
                Sionna ray tracing solves real paths off the walls and floor, using an optional local service (see README).
                Either way, the waves are drawn bigger and slower than real Wi-Fi so you can see them.
              </InfoTip>
            </div>
            {backend === 'sionna' && <SionnaSettings frequencyGHz={frequencyGHz} setFrequency={actions.setFrequency} settings={rtSettings} setSettings={actions.setRTSettings}
              status={status} error={error} result={sionnaResult ?? EMPTY_RT} onRetry={actions.retry} onExportPaths={actions.exportPaths}/>}
          </Fold>
        </div>
      </div>
      <div className="controls-foot">
        <Spec fill><Button size="sm" icon={<ArrowDownToLine/>} onClick={actions.exportScene}>Export</Button></Spec>
        <Spec fill><Button size="sm" icon={<RotateCcw/>} onClick={actions.reset}>Reset</Button></Spec>
      </div>
    </div>
  </Surface>
}

export default memo(Controls)
