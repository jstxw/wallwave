import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject, type Dispatch, type SetStateAction } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Grid, Html, Line, OrbitControls, PerformanceMonitor, Stats, TransformControls } from '@react-three/drei'
import { Button } from 'glisse'
import { Euler, Shape, Vector3, type Group, type PerspectiveCamera } from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { names, type ObjectId, type SceneConfig, type Vec3 } from './model'
import type { Palette } from './palette'
import { wallParts, type PropagationPath } from './propagation'
import { introReady, introState } from './ui/intro'
import { glassEnabled } from './ui/Surface'
import { useTheme } from './ui/theme'
import WaveField from './WaveField'
import { createClock, syncClock, updatePose, type AnimationClock } from './scene/clock'
import { Device, Person, WallBody } from './scene/objects'
import { PathLine } from './scene/PathLine'
import { HoverLens } from './scene/HoverLens'
import { fieldUniforms } from './scene/uniforms'
import { demoState, useDemo } from './demo/store'
import { setCameraMoved } from './ui/view'
import DemoCallout from './demo/DemoCallout'
import DemoScene3D from './demo/DemoScene3D'

/** The animation time goes back to App (time readout, path numbers) at most this often while playing. */
const COMMIT_MS = 200
/** Glass panels copy this canvas as their backdrop; keep the last frame readable while nothing is redrawn. */
const PRESERVE_BUFFER = typeof window === 'undefined' || new URLSearchParams(window.location.search).get('preserve') !== '0'
/** ?capture=1: a recorder drives frames one by one (demoState.advance). */
const CAPTURE = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('capture') === '1'

/** Narrow screens (phones): tighter framing, one label at a time, no hover lens. */
const NARROW = '(max-width: 640px)'
/** Canvases taller than this aspect get a framing fitted to the objects; wider ones keep the documented camera. */
const FIT_BELOW_ASPECT = 0.95

function useMedia(query: string) {
  const [match, setMatch] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches)
  useEffect(() => {
    const media = window.matchMedia?.(query)
    if (!media) return
    const update = () => setMatch(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [query])
  return match
}

/**
 * Narrow canvases: frame the objects (and their labels) as tightly as the canvas allows, from the usual viewing
 * direction, so nothing is tiny. Returns null for wide canvases, which keep the documented camera.
 */
function fitView(config: SceneConfig, aspect: number) {
  if (aspect >= FIT_BELOW_ASPECT) return null
  const points: Vector3[] = []
  const box = (cx: number, cz: number, r: number, top: number) => { for (const dx of [-r, r]) for (const dz of [-r, r]) points.push(new Vector3(cx + dx, 0, cz + dz), new Vector3(cx + dx, top, cz + dz)) }
  const { tx, rx, person, wall } = config.objects
  box(tx.position[0], tx.position[2], 0.45, tx.position[1] + 1.2)
  box(rx.position[0], rx.position[2], 0.45, rx.position[1] + 1.2)
  box(person.position[0], person.position[2], 0.5, person.position[1] + 2.75)
  const turn = new Euler(...wall.rotation)
  for (const part of wallParts(wall)) {
    const [w, h, d] = part.dimensions
    for (const sx of [-0.5, 0.5]) for (const sy of [-0.5, 0.5]) for (const sz of [-0.5, 0.5]) points.push(new Vector3(sx * w, sy * h, sz * d).applyEuler(turn).add(new Vector3(...part.center)))
  }
  points.push(new Vector3(wall.position[0], wall.position[1] + wall.dimensions[1] / 2 + 0.7, wall.position[2]))
  const lo = new Vector3(Infinity, Infinity, Infinity), hi = new Vector3(-Infinity, -Infinity, -Infinity)
  points.forEach(p => { lo.min(p); hi.max(p) })
  const target = lo.clone().add(hi).multiplyScalar(0.5)
  const back = new Vector3(10, 8.5, 12).sub(new Vector3(-0.2, 0.6, 0)).normalize() // the usual viewing direction
  const right = new Vector3(0, 1, 0).cross(back).normalize(), up = back.clone().cross(right)
  const tan = Math.tan(21 * Math.PI / 180)
  let distance = 4
  for (const p of points) {
    const v = p.clone().sub(target), x = v.dot(right), y = v.dot(up), z = v.dot(back)
    // Leave room for the floating bars: more at the top than at the bottom.
    distance = Math.max(distance, z + Math.abs(x) / (tan * aspect * 0.86), z + Math.max(y / (tan * 0.7), -y / (tan * 0.82)))
  }
  return { position: target.clone().addScaledVector(back, Math.min(distance, 28)), target }
}

function Camera({ reset, config }: { reset: number; config: SceneConfig }) {
  const controls = useRef<OrbitControlsImpl>(null)
  const { camera, size, invalidate } = useThree()
  const fitInputs = useRef(config)
  fitInputs.current = config
  const home = useRef({ position: new Vector3(), target: new Vector3() })
  useEffect(() => {
    // Drop leftover drag momentum first, so the reset view doesn't drift (and re-show "Reset view") afterwards.
    const orbit = controls.current
    if (orbit) { const damping = orbit.enableDamping; orbit.enableDamping = false; orbit.update(); orbit.enableDamping = damping }
    const fit = fitView(fitInputs.current, size.width / size.height)
    if (fit) { camera.position.copy(fit.position); controls.current?.target.copy(fit.target) }
    else { camera.position.set(10, 8.5, 12).multiplyScalar(Math.max(1, 1.2 / (size.width / size.height))); controls.current?.target.set(-0.2, 0.6, 0) }
    controls.current?.update()
    home.current.position.copy(camera.position)
    if (controls.current) home.current.target.copy(controls.current.target)
    setCameraMoved(false)
    invalidate()
  }, [reset, camera, size.width, size.height, invalidate, config.preset])
  // Show "Reset view" only once the user has orbited, panned or zoomed away from that framing.
  useEffect(() => {
    const orbit = controls.current
    if (!orbit) return
    const check = () => {
      if (demoState.active) return
      const h = home.current
      setCameraMoved(camera.position.distanceTo(h.position) > 0.08 || orbit.target.distanceTo(h.target) > 0.08)
    }
    orbit.addEventListener('change', check)
    return () => orbit.removeEventListener('change', check)
  }, [camera])
  // Scripted sequences place the camera exactly (orbit controls off). The user's view is saved when a sequence starts
  // and put back when it ends.
  const saved = useRef({ active: false, position: new Vector3(), target: new Vector3() })
  useFrame(() => {
    const keep = saved.current, orbit = controls.current, lens = camera as PerspectiveCamera
    if (demoState.active && !keep.active) {
      keep.active = true
      keep.position.copy(camera.position)
      if (orbit) keep.target.copy(orbit.target)
    } else if (!demoState.active && keep.active) {
      keep.active = false
      camera.position.copy(keep.position)
      if (lens.fov !== 42) { lens.fov = 42; lens.updateProjectionMatrix() }
      if (orbit) { orbit.target.copy(keep.target); orbit.enabled = true; orbit.update() }
      invalidate()
    }
    const shot = demoState.active ? demoState.camera : null
    if (shot) {
      if (orbit) { orbit.enabled = false; orbit.target.set(...shot.target) }
      camera.position.set(...shot.position)
      camera.lookAt(...shot.target)
      const fov = shot.fov ?? 42
      if (lens.fov !== fov) { lens.fov = fov; lens.updateProjectionMatrix() }
    } else if (demoState.active && orbit && !orbit.enabled) orbit.enabled = true
  })
  return <OrbitControls ref={controls} makeDefault minDistance={4} maxDistance={28} maxPolarAngle={Math.PI / 2.02} enableDamping/>
}

/**
 * Advances the scene's own animation clock every frame while playing. The person, the hand's wave and the hand path
 * follow it imperatively; App only hears about the time a few times a second (and straight away on pause). Frames are
 * requested only while something moves (playing, opening ripple); otherwise the canvas renders on demand.
 */
function ClockDriver({ clock, config, setConfig }: { clock: AnimationClock; config: SceneConfig; setConfig: Dispatch<SetStateAction<SceneConfig>> }) {
  const invalidate = useThree(s => s.invalidate)
  const commit = useCallback(() => {
    const delta = clock.time - clock.committed
    clock.lastCommit = performance.now()
    if (Math.abs(delta) < 1e-9) return
    clock.committed = clock.time
    setConfig(c => ({ ...c, animationTime: c.animationTime + delta }))
  }, [clock, setConfig])
  useLayoutEffect(() => { syncClock(clock, config); invalidate() }, [clock, config, invalidate])
  useLayoutEffect(() => { if (config.playing) clock.lastCommit = performance.now(); else commit() }, [config.playing, clock, commit])
  const scripted = useRef(false)
  useFrame((state, delta) => {
    if (demoState.active) {
      // A scripted sequence owns time (and maybe the pose); App's clock is left alone and resumed afterwards.
      scripted.current = true
      clock.time = demoState.clock
      if (demoState.pose) updatePose(clock, demoState.pose.gesture, demoState.pose.time)
      else updatePose(clock)
      if (!CAPTURE) state.invalidate()
      return
    }
    if (scripted.current) { scripted.current = false; clock.time = clock.committed; updatePose(clock) }
    if (clock.playing) {
      clock.time += Math.min(delta, 0.1)
      updatePose(clock)
      if (performance.now() - clock.lastCommit >= COMMIT_MS) commit()
    }
    if (clock.playing || introState() !== 'done') state.invalidate()
  })
  return null
}

/** Scripted sequences: the callout next to an object, and frame-by-frame rendering for the recorder (?capture=1). */
function DemoLayer({ config, portal }: { config: SceneConfig; portal: RefObject<HTMLDivElement | null> }) {
  const demo = useDemo()
  const advance = useThree(s => s.advance)
  useEffect(() => {
    if (!CAPTURE) return
    demoState.advance = (timestampMs: number) => advance(timestampMs / 1000) // R3F's clock runs in seconds
    return () => { demoState.advance = null }
  }, [advance])
  const callout = demo.active ? demo.callout : null
  if (!callout) return null
  const anchor = config.objects[callout.anchor]
  const lift = callout.anchor === 'person' ? 2.75 : callout.anchor === 'wall' ? anchor.dimensions[1] / 2 + 0.6 : 1.25
  const at = new Vector3(0, lift, 0).applyEuler(new Euler(...anchor.rotation)).add(new Vector3(...anchor.position)).toArray() as Vec3
  return <Html portal={portal as RefObject<HTMLElement>} center position={at} zIndexRange={[30, 20]} style={{ pointerEvents: 'none' }}>
    <DemoCallout text={callout.text} opacity={callout.opacity} anchor={callout.anchor}/>
  </Html>
}

/** Mix two #rrggbb colours in sRGB (as a designer would), t = share of b. */
function mixHex(a: string, b: string, t: number) {
  const ca = parseInt(a.slice(1), 16), cb = parseInt(b.slice(1), 16)
  const ch = (shift: number) => Math.round(((ca >> shift) & 255) * (1 - t) + ((cb >> shift) & 255) * t)
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`
}

/**
 * The room's floor: a faint tint and outline. "Different room" gets a different footprint (an L-shaped room, the
 * corner cut away) and a warmer tint, so the layout change reads at a glance. Display only.
 */
function RoomFloor({ config, palette, dark }: { config: SceneConfig; palette: Palette; dark: boolean }) {
  const changed = config.preset === 'changed-room'
  const outline = useMemo<[number, number][]>(() => changed
    ? [[-5.8, -4.4], [5.4, -4.4], [5.4, 1.1], [3.7, 1.1], [3.7, 4.9], [-5.8, 4.9]]
    : [[-6, -4.6], [6, -4.6], [6, 4.6], [-6, 4.6]], [changed])
  const shape = useMemo(() => { const s = new Shape(); outline.forEach(([x, z], i) => i ? s.lineTo(x, -z) : s.moveTo(x, -z)); s.closePath(); return s }, [outline])
  const tint = useMemo(() => mixHex(palette.floor, changed ? '#f59e0b' : palette.accent, changed ? (dark ? 0.05 : 0.07) : (dark ? 0.015 : 0.02)), [palette, changed, dark])
  const line = useMemo(() => [...outline, outline[0]].map(([x, z]) => [x, 0.004, z] as Vec3), [outline])
  return <>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.025, 0]} raycast={() => null}><shapeGeometry args={[shape]}/><meshBasicMaterial color={tint}/></mesh>
    <Line points={line} color={palette.gridSection} lineWidth={1} transparent opacity={dark ? 0.8 : 0.9}/>
  </>
}

/** One frame for every React update (selection, theme, paths…), since the canvas renders on demand. */
function RenderOnChange() {
  const invalidate = useThree(s => s.invalidate)
  useEffect(() => { invalidate() })
  return null
}

/** Tells the opening ripple the room is ready: shaders compiled and two frames drawn (wave points included). */
function IntroGate() {
  const { gl, scene, camera, invalidate } = useThree()
  const frames = useRef(-1)
  useEffect(() => {
    let cancelled = false
    const compiled = typeof gl.compileAsync === 'function' ? gl.compileAsync(scene, camera) : Promise.resolve(gl.compile(scene, camera))
    compiled.catch(() => undefined).then(() => { if (!cancelled) { frames.current = 0; invalidate() } })
    return () => { cancelled = true }
  }, [gl, scene, camera, invalidate])
  useFrame(state => {
    if (frames.current < 0) return
    frames.current++
    if (frames.current === 2) introReady('scene')
    if (frames.current < 2) state.invalidate()
  })
  return null
}

function Lights({ palette, dark }: { palette: Palette; dark: boolean }) {
  return <>
    <ambientLight intensity={dark ? 0.35 : 0.55}/>
    <hemisphereLight args={[dark ? '#c9d4e6' : '#ffffff', palette.floor, dark ? 0.9 : 1.15]}/>
    <directionalLight position={[4, 12, 6]} intensity={dark ? 1.6 : 2.1} castShadow shadow-mapSize={[1024, 1024]} shadow-camera-left={-8} shadow-camera-right={8} shadow-camera-top={8} shadow-camera-bottom={-8} shadow-bias={-0.0008} shadow-normalBias={0.02}/>
    <directionalLight position={[-6, 5, -4]} intensity={dark ? 0.35 : 0.45} color={dark ? '#9fb3ff' : '#dfe7ff'}/>
  </>
}

/** Plain floor in the theme colour, with soft shadows laid over it. */
function Floor({ palette, dark }: { palette: Palette; dark: boolean }) {
  return <>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.03, 0]}><planeGeometry args={[120, 120]}/><meshBasicMaterial color={palette.floor}/></mesh>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow><planeGeometry args={[40, 40]}/><shadowMaterial color={dark ? '#000000' : '#1d2738'} opacity={dark ? 0.42 : 0.14} transparent depthWrite={false}/></mesh>
  </>
}

function pathColor(path: PropagationPath, palette: Palette) {
  if (path.kind === 'transmitted') return palette.pathTransmitted
  return path.kind === 'direct' || path.id === 'direct' ? palette.pathDirect : palette.pathReflected
}

const pill = { '--lg-corner-shape': 'round', borderRadius: 999 } as CSSProperties

/** In-scene label: a real button of liquid glass (plain when glass is off). */
function ObjectLabel({ id, selected, select }: { id: ObjectId; selected: boolean; select: (id: ObjectId) => void }) {
  const className = `object-label ${id}${selected ? ' selected' : ''}`
  if (!glassEnabled) return <button className={className} onClick={() => select(id)}><i className="dot"/>{names[id]}</button>
  return <Button variant="glass" size="sm" className={className} style={pill} onClick={() => select(id)}><i className="dot"/>{names[id]}</Button>
}

function Movable({ id, config, clock, selected, select, dragging, setConfig, portal, palette, dark, hover, uniforms, labels }: { portal: RefObject<HTMLDivElement | null>; id: ObjectId; config: SceneConfig; clock: AnimationClock; selected: ObjectId; select: (id: ObjectId) => void; dragging: boolean; setConfig: Dispatch<SetStateAction<SceneConfig>>; palette: Palette; dark: boolean; hover: (id: ObjectId, on: boolean) => void; uniforms: ReturnType<typeof fieldUniforms>; labels: boolean }) {
  const ref = useRef<Group>(null), obj = config.objects[id], isSelected = selected === id
  // Each in-scene label is its own React root inside drei's Html, re-rendered whenever the Html renders: keep the same
  // element so React skips it unless the label really changes.
  const ly = id === 'person' ? 2.45 : id === 'wall' ? obj.dimensions[1] / 2 + 0.35 : 0.95, lz = id === 'wall' ? -obj.dimensions[2] / 2 + 0.3 : 0
  const labelHtml = useMemo(() => labels ? <Html portal={portal as RefObject<HTMLElement>} center position={[0, ly, lz]} zIndexRange={[20, 10]}><ObjectLabel id={id} selected={isSelected} select={select}/></Html> : null, [labels, portal, ly, lz, id, isSelected, select])
  if (id === 'wall' && !config.wall.visible) return null
  const move = () => { if (!ref.current) return; const position = ref.current.position.toArray() as Vec3; setConfig(c => ({ ...c, objects: { ...c.objects, [id]: { ...c.objects[id], position } } })) }
  const ringColor = isSelected ? palette.selected : id === 'tx' ? palette.tx : id === 'rx' ? palette.rx : palette.person
  return <>
    <group ref={ref} position={obj.position} rotation={obj.rotation} onClick={e => { e.stopPropagation(); select(id) }} onPointerOver={e => { e.stopPropagation(); hover(id, true) }} onPointerOut={() => hover(id, false)}>
      {id === 'person' ? <Person clock={clock} palette={palette}/> : id === 'wall' ? <WallBody object={obj} palette={palette} dark={dark} selected={isSelected} uniforms={uniforms}/> : <Device id={id} object={obj} palette={palette}/>}
      {labelHtml}
      {id !== 'wall' && <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -obj.position[1] + 0.012, 0]}><ringGeometry args={[id === 'person' ? 0.56 : 0.46, id === 'person' ? 0.585 : 0.485, 72]}/><meshBasicMaterial color={ringColor} transparent opacity={isSelected ? 0.85 : 0.4} depthWrite={false}/></mesh>}
    </group>
    {dragging && isSelected && <TransformControls object={ref as RefObject<Group>} mode="translate" onMouseUp={move} onObjectChange={move}/>}
  </>
}

export interface SceneProps { probes: { id: string; position: Vec3 }[]; paths: PropagationPath[]; config: SceneConfig; setConfig: Dispatch<SetStateAction<SceneConfig>>; selected: ObjectId; select: (id: ObjectId) => void; cameraReset: number; dragging: boolean }

export default function Scene({ config, setConfig, selected, select, cameraReset, dragging, paths, probes }: SceneProps) {
  const portal = useRef<HTMLDivElement>(null)
  const { theme, palette } = useTheme()
  const dark = theme === 'dark'
  const [clock] = useState(() => createClock(config))
  const selectNow = useRef(select)
  selectNow.current = select
  const stableSelect = useCallback((id: ObjectId) => selectNow.current(id), [])
  const uniforms = useMemo(fieldUniforms, [])
  const demo = useDemo()
  // Scripted sequences (src/demo/) can move objects; they put the user's scene back when they stop.
  useLayoutEffect(() => { demoState.scene = { config, setConfig } }, [config, setConfig])
  useEffect(() => () => { demoState.scene = null }, [])
  // Adaptive quality: lower resolution and fewer wave points when frames get slow; [data-perf] lets the UI follow.
  const [lowPerf, setLowPerf] = useState(false)
  const stuck = useRef(false)
  useEffect(() => { document.documentElement.dataset.perf = lowPerf ? 'low' : 'ok' }, [lowPerf])
  const showStats = useMemo(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('perf'), [])
  const lastProbe = probes[probes.length - 1]
  // Hover: one object at a time (a short grace period absorbs out/over pairs between an object's own parts).
  const [hovered, setHovered] = useState<ObjectId | null>(null)
  const leave = useRef(0)
  const hover = useCallback((id: ObjectId, on: boolean) => {
    window.clearTimeout(leave.current)
    if (on) { setHovered(id); document.body.style.cursor = 'pointer' }
    else leave.current = window.setTimeout(() => { setHovered(h => h === id ? null : h); document.body.style.cursor = '' }, 70)
  }, [])
  useEffect(() => () => { window.clearTimeout(leave.current); document.body.style.cursor = '' }, [])
  // Touch and narrow screens: no hover lens; it only flashes briefly when something is selected.
  const touch = useMedia('(hover: none)'), narrow = useMedia(NARROW), flashOnly = touch || narrow
  const [tapped, setTapped] = useState<ObjectId | null>(null)
  const lastSelected = useRef(selected)
  useEffect(() => {
    if (selected === lastSelected.current) return
    lastSelected.current = selected
    if (!flashOnly) return
    setTapped(selected)
    const timer = window.setTimeout(() => setTapped(null), 900)
    return () => window.clearTimeout(timer)
  }, [selected, flashOnly])
  const lensTarget = dragging || demo.active ? null : flashOnly ? tapped : hovered
  return <div ref={portal} className="scene-canvas"><Canvas frameloop={CAPTURE ? 'never' : 'demand'} flat shadows camera={{ position: [10, 8.5, 12], fov: 42 }} dpr={lowPerf ? 1 : [1, 1.5]}
    gl={{ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: PRESERVE_BUFFER }} onCreated={({ gl }) => gl.domElement.setAttribute('data-glisse-backdrop', '')}>
    <ClockDriver clock={clock} config={config} setConfig={setConfig}/>
    {config.playing && !CAPTURE && <PerformanceMonitor flipflops={3} onDecline={() => setLowPerf(true)} onIncline={() => { if (!stuck.current) setLowPerf(false) }} onFallback={() => { stuck.current = true; setLowPerf(true) }}/>}
    <color attach="background" args={[palette.background]}/><fog attach="fog" args={[palette.background, 24, 50]}/>
    <Lights palette={palette} dark={dark}/>
    <Floor palette={palette} dark={dark}/>
    <RoomFloor config={config} palette={palette} dark={dark}/>
    <Grid position={[0, 0, 0]} args={[24, 24]} cellSize={0.5} cellThickness={0.6} cellColor={palette.gridCell} sectionSize={2} sectionThickness={0.9} sectionColor={palette.gridSection} fadeDistance={30} fadeStrength={1.4} infiniteGrid renderOrder={-1}/>
    {(Object.keys(config.objects) as ObjectId[]).map(id => <Movable key={id} id={id} portal={portal} config={config} clock={clock} setConfig={setConfig} selected={selected} select={stableSelect} dragging={dragging} palette={palette} dark={dark} hover={hover} uniforms={uniforms} labels={!demo.active && (!narrow || id === selected)}/>)}
    <HoverLens target={lensTarget && (lensTarget !== 'wall' || config.wall.visible) ? lensTarget : null} config={config} portal={portal} lowPerf={lowPerf} accent={palette.accent}/>
    {paths.map(path => <PathLine key={path.id} path={path} color={pathColor(path, palette)} opacity={dark ? 0.6 : 0.5} clock={clock}/>)}
    {probes.map(probe => <mesh key={probe.id} position={probe.position}><octahedronGeometry args={[0.09]}/><meshBasicMaterial color={palette.pathTransmitted} wireframe/></mesh>)}
    {lastProbe && <Html portal={portal as RefObject<HTMLElement>} position={[lastProbe.position[0], lastProbe.position[1] + 0.4, lastProbe.position[2]]} center zIndexRange={[15, 0]} style={{ pointerEvents: 'none' }}><span className="probe-label">Field probes</span></Html>}
    <WaveField config={config} clock={clock} palette={palette} dark={dark} lowPerf={lowPerf} uniforms={uniforms}/>
    <DemoLayer config={config} portal={portal}/>
    {demo.active && <DemoScene3D/>}
    <Camera reset={cameraReset} config={config}/>
    <RenderOnChange/>
    <IntroGate/>
    {showStats && <Stats/>}
  </Canvas></div>
}
