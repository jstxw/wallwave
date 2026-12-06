import { memo } from 'react'
import { Button, Toolbar } from 'glisse'
import { Pause, Play, RotateCcw } from 'lucide-react'
import Surface from '../ui/Surface'
import { Spec } from './fields'

// Stable icon elements: Glisse's Button re-measures itself whenever its icon changes, and the time ticks 5×/s.
const PLAY = <Play fill="currentColor"/>
const PAUSE = <Pause fill="currentColor"/>
const RESTART = <RotateCcw/>

/**
 * Playback for the whole simulation (waves, person and time), floating at the bottom centre of the room:
 * play/pause (the one filled action), restart, and the time. One shared 32 px height.
 */
function Playback({ playing, time, onToggle, onRestart }: { playing: boolean; time: number; onToggle: () => void; onRestart: () => void }) {
  return <Toolbar className="playback" aria-label="Playback" data-intro-children="" items={[
    <Spec><Button variant="filled" size="md" className="play" icon={playing ? PAUSE : PLAY}
      title={playing ? 'Pause everything: waves, person and time' : 'Play everything'} onClick={onToggle}>{playing ? 'Pause' : 'Play'}</Button></Spec>,
    <Spec><Button size="md" icon={RESTART} aria-label="Restart" title="Back to 0 s" onClick={onRestart}/></Spec>,
    <Surface className="time-pill"><span className="play-time num" data-testid="play-time" data-intro-ripple="">{time.toFixed(1)} s</span></Surface>,
  ]}/>
}

export default memo(Playback)
