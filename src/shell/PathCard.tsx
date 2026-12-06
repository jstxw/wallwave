import { memo, useRef } from 'react'
import Surface from '../ui/Surface'
import InfoTip from '../ui/InfoTip'
import { usePalette } from '../ui/theme'
import type { PropagationResult } from '../propagation'
import { crossingText, pathKind, pathName } from './labels'
import { useWaveRipple } from './useWaveRipple'

/** Bottom-left readout: length and delay of each signal path. */
function PathCard({ result, sionna, status, floating }: {
  result: PropagationResult; sionna: boolean; status: 'loading' | 'ready' | 'error'
  /** Wide layout: waves bounce off the card and ripple its text. */
  floating: boolean
}) {
  const body = useRef<HTMLDivElement>(null)
  const card = useRef<HTMLElement | null>(null)
  useWaveRipple(card, body, floating)
  const palette = usePalette()
  const colour = { direct: palette.pathDirect, reflected: palette.pathReflected, transmitted: palette.pathTransmitted }
  const empty = status === 'loading' ? 'Calculating paths…' : status === 'error' ? 'No paths. Check the signal model.' : 'No paths found.'
  return <Surface className="path-card" role="region" aria-label="Signal paths" data-intro="" {...(floating ? { 'data-wave-reflector': '' } : {})}>
    <div className="card-body" ref={el => { body.current = el; card.current = el?.parentElement ?? null }} data-intro-ripple="">
      <div className="card-head">
        <h2>Signal paths{sionna && result.paths.length > 0 && <span className="count num">{result.paths.length}</span>}</h2>
        <InfoTip label="About the paths" placement="left">
          {sionna
            ? 'Paths from the Sionna solver. It models the walls and floor only, not the person, so gestures don’t change them.'
            : 'How far the signal travels and how long it takes. The waves are drawn bigger and slower than real Wi-Fi so you can see them.'}
          {' '}Hiding the wall doesn’t remove it.
        </InfoTip>
      </div>
      {result.paths.length === 0
        ? <p className="path-empty">{empty}</p>
        : <ul className={`path-list ${sionna ? 'long' : ''}`}>
          {result.paths.map(path => {
            const probe = path.targetId?.startsWith('probe-') ? ` · to probe ${path.targetId.slice(6)}` : ''
            const note = sionna ? `${path.gainDb?.toFixed(1)} dB${probe}` : crossingText(path.wallCrossings)
            return <li key={path.id} className={`path-stat ${path.id} ${path.kind ?? ''}`}>
              <i className="path-dot" style={{ background: colour[pathKind(path)] }}/>
              <span className="path-name">{pathName(path)}<small>{note}</small></span>
              <span className="path-values"><strong className="num">{path.lengthM.toFixed(2)} m</strong><span className="num">{path.delayNs.toFixed(1)} ns</span></span>
            </li>
          })}
        </ul>}
    </div>
  </Surface>
}

export default memo(PathCard)
