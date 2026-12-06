import { Component, lazy, memo, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useCameraMoved } from './ui/view'
import { Button } from 'glisse'
import { Focus } from 'lucide-react'
import InfoTip from './ui/InfoTip'
import { useTheme } from './ui/theme'
import { INTRO_MS, introReady, onIntroStart } from './ui/intro'
import { useDemo } from './demo/store'
import { demoNames, playDemo, type DemoName } from './demo'
import DemoTag from './demo/DemoTag'
import { linkSummary, moveToNewSpace, type RoomReference } from './roomTransfer'
import { makeScene, type ObjectId, type Vec3 } from './model'
import { usePropagation, type BackendMode } from './usePropagation'
import { defaultRTSettings, solverRequest } from './sionna'
import Controls, { type ControlActions } from './shell/Controls'
import PathCard from './shell/PathCard'
import TopBar, { type Tab } from './shell/TopBar'
import Playback from './shell/Playback'
import { Spec } from './shell/fields'
import { useMediaQuery } from './shell/fields'
import { download } from './shell/labels'
import { useIntroRipple } from './shell/useIntroRipple'

// The 3D scene and the results page load in their own chunks, so the shell paints first.
const Scene = lazy(() => import('./Scene'))
const Results = lazy(() => import('./Results'))

class SceneBoundary extends Component<{ children: ReactNode }, { error: boolean }> {
  state = { error: false }
  static getDerivedStateFromError() { return { error: true } }
  render() {
    return this.state.error
      ? <div className="scene-fallback"><h2>The 3D view can’t load here</h2><p>Turn on WebGL or hardware acceleration in your browser, then reload. The controls still work.</p></div>
      : this.props.children
  }
}

/** Bottom right of the room: how to move around, and "reset view". */
const ViewTools = memo(function ViewTools({ onResetCamera }: { onResetCamera: () => void }) {
  const moved = useCameraMoved()
  return <div className="view-tools" data-intro-children="">
    <span className="view-help">
      <InfoTip label="How to move around">Drag to turn, right-drag to pan, scroll to zoom. One grid square is 0.5 m.</InfoTip>
    </span>
    <span className="reset-view" data-hidden={moved ? undefined : ''}>
      <Spec><Button size="md" icon={<Focus/>} aria-label="Reset camera" title="Reset view" onClick={onResetCamera}/></Spec>
    </span>
  </div>
})

/** True once the shell's first frame is on screen, so the 3D scene's heavy start-up never delays it. */
function useAfterFirstFrame() {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let id = requestAnimationFrame(() => { id = requestAnimationFrame(() => setReady(true)) })
    return () => cancelAnimationFrame(id)
  }, [])
  return ready
}

/** Bending is most of what glass costs: switch it off when the scene reports low performance. */
function useLowPowerGlass() {
  useEffect(() => {
    const html = document.documentElement
    const sync = () => {
      if (html.dataset.perf === 'low') html.setAttribute('data-glisse-refraction', 'off')
      else html.removeAttribute('data-glisse-refraction')
    }
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(html, { attributes: true, attributeFilter: ['data-perf'] })
    return () => observer.disconnect()
  }, [])
}

/**
 * Scripted video sequences (src/demo/): ?demo=<name> plays one once the page is ready (after the opening ripple and
 * once the 3D canvas exists); Shift+D plays or replays the default one.
 */
function useDemoTriggers() {
  useEffect(() => {
    let timer = 0, frame = 0
    const name = new URLSearchParams(window.location.search).get('demo')
    const whenCanvas = (go: () => void) => {
      if (document.querySelector('canvas[data-engine]')) go()
      else frame = requestAnimationFrame(() => whenCanvas(go))
    }
    const unsubscribe = name && (demoNames as readonly string[]).includes(name)
      ? onIntroStart(startedAt => {
        timer = window.setTimeout(() => whenCanvas(() => playDemo(name as DemoName)), Math.max(0, startedAt + INTRO_MS - performance.now()))
      })
      : () => {}
    const onKey = (event: KeyboardEvent) => {
      if (!event.shiftKey || event.metaKey || event.ctrlKey || event.altKey || event.key.toLowerCase() !== 'd') return
      if ((event.target as HTMLElement | null)?.closest?.('input, select, textarea, [contenteditable="true"]')) return
      playDemo()
    }
    window.addEventListener('keydown', onKey)
    return () => { unsubscribe(); window.clearTimeout(timer); cancelAnimationFrame(frame); window.removeEventListener('keydown', onKey) }
  }, [])
}

const EMPTY_RT = { backend: 'Sionna RT' as const, paths: [] }

export default function App() {
  const { theme, palette, toggleTheme } = useTheme()
  // Browser chrome follows the chosen theme, not just the system one.
  useEffect(() => {
    document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach(meta => { meta.content = palette.background })
  }, [palette.background])
  const appRef = useRef<HTMLDivElement>(null)
  const intro = useIntroRipple(appRef)
  useEffect(() => introReady('shell'), [])
  useLowPowerGlass()
  useDemoTriggers()
  const demo = useDemo()
  const sceneMayStart = useAfterFirstFrame()
  const [tab, setTab] = useState<Tab>('scene')
  const [config, setConfig] = useState(() => makeScene())
  const [selected, setSelected] = useState<ObjectId>('person')
  const [objectsOpen, setObjectsOpen] = useState(false)
  const [cameraReset, setCameraReset] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [backend, setBackend] = useState<BackendMode>('illustrative')
  const [rtSettings, setRTSettings] = useState(defaultRTSettings)
  const [roomReference, setRoomReference] = useState<RoomReference | null>(null)
  const { result, status, error, refresh } = usePropagation(config, backend, rtSettings)
  // The panel floats over the room (and waves bounce off it) only in the wide layout.
  const floating = useMediaQuery('(min-width: 901px)')

  // Latest values for the stable callbacks below.
  const latest = useRef({ config, result, status, rtSettings, backend, roomReference, selected, refresh })
  useLayoutEffect(() => { latest.current = { config, result, status, rtSettings, backend, roomReference, selected, refresh } })

  // Selecting an object (here or in the room) opens its settings.
  const select = useCallback((id: ObjectId) => { setSelected(id); setObjectsOpen(true) }, [])
  const resetCamera = useCallback(() => setCameraReset(n => n + 1), [])

  const actions = useMemo<ControlActions & { togglePlay: () => void; restart: () => void }>(() => ({
    pickLayout: id => { setConfig(c => ({ ...makeScene(id), gesture: c.gesture, playing: c.playing })); setDragging(false) },
    setGesture: gesture => setConfig(c => ({ ...c, gesture, animationTime: 0 })),
    togglePlay: () => setConfig(c => ({ ...c, playing: !c.playing })),
    restart: () => setConfig(c => ({ ...c, animationTime: 0 })),
    select,
    setPosition: (axis, value) => {
      if (!Number.isFinite(value)) return
      const id = latest.current.selected
      setConfig(c => {
        const position = [...c.objects[id].position] as Vec3
        position[axis] = Math.min(12, Math.max(axis === 1 ? 0 : -12, value))
        return { ...c, objects: { ...c.objects, [id]: { ...c.objects[id], position } } }
      })
    },
    setRotation: degrees => {
      if (!Number.isFinite(degrees)) return
      const id = latest.current.selected, yaw = Math.max(-180, Math.min(180, degrees)) * Math.PI / 180
      setConfig(c => ({ ...c, objects: { ...c.objects, [id]: { ...c.objects[id], rotation: [0, yaw, 0] } } }))
    },
    toggleDragging: () => setDragging(v => !v),
    setWallVisible: visible => setConfig(c => ({ ...c, wall: { ...c.wall, visible } })),
    setBackend,
    setRTSettings: update => setRTSettings(update),
    setFrequency: frequencyGHz => setConfig(c => ({ ...c, frequencyGHz })),
    retry: () => latest.current.refresh(),
    exportPaths: () => { const { config, rtSettings, result } = latest.current; download({ request: solverRequest(config, rtSettings), result }, 'wallwave-rt-paths.json') },
    moveRoom: () => {
      if (latest.current.status !== 'ready') return
      // Pause first: the scene then hands back its exact time, so both rooms keep the same pose.
      setConfig(c => c.playing ? { ...c, playing: false } : c)
      window.setTimeout(() => {
        const { config, result, status, rtSettings } = latest.current
        if (status !== 'ready') return
        setRoomReference(structuredClone({ scene: config, result, settings: rtSettings, capturedAt: new Date().toISOString() }))
        setConfig(moveToNewSpace(config))
        setDragging(false)
        setCameraReset(n => n + 1)
      }, 0)
    },
    restoreRoom: () => {
      const reference = latest.current.roomReference
      if (!reference) return
      setBackend(reference.result.backend === 'Sionna RT' ? 'sionna' : 'illustrative')
      setRTSettings(structuredClone(reference.settings))
      setConfig({ ...structuredClone(reference.scene), playing: false })
      setDragging(false)
      setCameraReset(n => n + 1)
    },
    exportComparison: () => {
      const { roomReference, config, result, rtSettings } = latest.current
      download({ source: roomReference, target: { scene: config, result, settings: rtSettings }, generalization: { status: 'not_run', reason: 'No trained model or labeled target-room evaluation is loaded.' } }, 'wallwave-room-transfer.json')
    },
    exportScene: () => { const { config, backend, rtSettings } = latest.current; download({ ...config, propagation: { backend, settings: rtSettings } }, 'wallwave-scene.json') },
    reset: () => {
      setRoomReference(null); setBackend('illustrative'); setRTSettings(defaultRTSettings)
      setConfig(makeScene()); setSelected('person'); setObjectsOpen(false); setDragging(false); setCameraReset(n => n + 1)
    },
  }), [select])

  const link = linkSummary(result)
  const sionnaResult = backend === 'sionna' && status === 'ready' ? result : null

  return <div ref={appRef} className={`app${intro ? ' intro' : ''}`} data-tab={tab} data-ui-hidden={demo.uiHidden ? '' : undefined}>
    <TopBar tab={tab} onTab={setTab} theme={theme} onToggleTheme={toggleTheme}/>

    {tab === 'results'
      ? <main className="results-main"><Suspense fallback={<p className="page-loading">Loading results…</p>}><Results/></Suspense></main>
      : <>
        <main className="stage">
          <div className="stage-canvas" data-intro="">
            <SceneBoundary>
              {sceneMayStart && <Suspense fallback={null}>
                <Scene probes={result.probes ?? []} paths={result.paths} config={config} setConfig={setConfig} selected={selected} select={select} cameraReset={cameraReset} dragging={dragging}/>
              </Suspense>}
            </SceneBoundary>
          </div>
          <Playback playing={config.playing} time={config.animationTime} onToggle={actions.togglePlay} onRestart={actions.restart}/>
          <ViewTools onResetCamera={resetCamera}/>
        </main>
        <PathCard result={backend === 'sionna' && status !== 'ready' ? EMPTY_RT : result} sionna={backend === 'sionna'} status={status} floating={floating}/>

        <Controls floating={floating}
          preset={config.preset} gesture={config.gesture}
          selected={selected} object={config.objects[selected]} wallVisible={config.wall.visible} dragging={dragging}
          objectsOpen={objectsOpen} onObjectsOpen={setObjectsOpen}
          backend={backend} rtSettings={rtSettings} frequencyGHz={config.frequencyGHz}
          status={status} error={error} sionnaResult={sionnaResult} liveBackend={result.backend}
          reference={roomReference} pathCount={link.pathCount} earliestDelayNs={link.earliestDelayNs} strongestGainDb={link.strongestGainDb}
          actions={actions}/>
      </>}
    <DemoTag/>
  </div>
}
