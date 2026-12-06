// Demo-only 3D extras, drawn inside the scene's canvas while a sequence plays: the signal paths lighting up with
// travelling pulses and small labels, and the computed signal strip next to an object. Everything follows the
// director state every frame (no React renders per frame).
import { useLayoutEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Html, Line } from '@react-three/drei'
import { Glass } from 'glisse'
import type { Group, Mesh, MeshBasicMaterial } from 'three'
import type { Line2, LineMaterial } from 'three-stdlib'
import type { Vec3 } from '../model'
import { palettes } from '../palette'
import { glassEnabled } from '../ui/Surface'
import CsiStrip from './CsiStrip'
import { endpoints, pathKinds, signalPaths } from './signal'
import { demoState, useDemo, type PathKind } from './store'
import './demo.css'

const theme = () => palettes[typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light']
const colorOf = (kind: PathKind) => { const p = theme(); return kind === 'direct' ? p.pathDirect : kind === 'wall' ? p.pathReflected : kind === 'floor' ? p.pathTransmitted : p.tx }

/** Point at share s (0..1) of the way along a polyline, and the polyline up to there from share s0. */
function along(points: Vec3[], s0: number, s: number) {
  const lengths = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1], p[2] - points[i][2]))
  const total = lengths.reduce((a, b) => a + b, 0) || 1
  const at = (share: number): [Vec3, number] => {
    let d = Math.min(1, Math.max(0, share)) * total
    for (let i = 0; i < lengths.length; i++) {
      if (d <= lengths[i] || i === lengths.length - 1) { const k = lengths[i] ? Math.min(1, d / lengths[i]) : 0, a = points[i], b = points[i + 1]; return [[a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k], i] }
      d -= lengths[i]
    }
    return [points[points.length - 1], lengths.length - 1]
  }
  const [start, i0] = at(s0), [end, i1] = at(s)
  return { point: end, trail: [start, ...points.slice(i0 + 1, i1 + 1), end] }
}
const flat = (points: Vec3[]) => points.length > 1 ? points.flat() : [...points[0], ...points[0]]

function Beam({ kind }: { kind: PathKind }) {
  const line = useRef<Line2>(null), trail = useRef<Line2>(null), dot = useRef<Mesh>(null), anchor = useRef<Group>(null), label = useRef<HTMLDivElement>(null)
  useFrame(() => {
    const beam = demoState.beams.find(b => b.kind === kind), objects = demoState.scene?.config.objects, pose = demoState.pose
    const path = beam && objects && pose && beam.glow > 0.01 ? (() => { const e = endpoints(objects, pose.gesture, pose.time); return signalPaths(objects, e.tx, e.rx, e.hand).find(p => p.kind === kind) })() : undefined
    const on = !!path && path.amplitude > 0
    for (const r of [line, trail, dot]) if (r.current) r.current.visible = on
    if (label.current) label.current.style.opacity = on ? String(beam!.labelOpacity) : '0'
    if (!on || !beam || !path || !line.current || !trail.current || !dot.current || !anchor.current) return
    const color = colorOf(kind)
    line.current.geometry.setPositions(flat(path.points))
    const lm = line.current.material as LineMaterial
    lm.color.set(color); lm.opacity = 0.2 + 0.75 * beam.glow
    const showPulse = beam.pulse !== null
    trail.current.visible = dot.current.visible = showPulse
    if (showPulse) {
      const { point, trail: tail } = along(path.points, beam.pulse! - 0.16, beam.pulse!)
      trail.current.geometry.setPositions(flat(tail))
      ;(trail.current.material as LineMaterial).color.set(color)
      dot.current.position.set(...point)
      ;(dot.current.material as MeshBasicMaterial).color.set(color)
    }
    const bend = path.points.length > 2 ? path.points[1] : along(path.points, 0, 0.5).point
    anchor.current.position.set(bend[0], bend[1] + 0.3, bend[2])
    if (label.current && beam.label && label.current.dataset.text !== beam.label) { label.current.dataset.text = beam.label; label.current.lastElementChild!.textContent = beam.label }
    label.current?.style.setProperty('--dot', color)
  }, -1) // before drei's Html reads the label's position
  const pill = <><i className="demo-label-dot"/><span/></>
  return <>
    <Line ref={line} points={[[0, 0, 0], [0, 0, 1]]} lineWidth={3} transparent depthWrite={false} renderOrder={3}/>
    <Line ref={trail} points={[[0, 0, 0], [0, 0, 1]]} lineWidth={8} transparent opacity={0.9} depthWrite={false} renderOrder={4}/>
    <mesh ref={dot} renderOrder={5}><sphereGeometry args={[0.085, 20, 14]}/><meshBasicMaterial depthWrite={false}/></mesh>
    <group ref={anchor}>
      <Html center zIndexRange={[25, 15]} style={{ pointerEvents: 'none' }}>
        {glassEnabled ? <Glass ref={label} variant="regular" className="demo-label" style={{ opacity: 0 }}>{pill}</Glass> : <div ref={label} className="demo-label surface-plain" style={{ opacity: 0 }}>{pill}</div>}
      </Html>
    </group>
  </>
}

/** The strip floats beside its object (and follows it when it moves). */
function StripAnchor() {
  const group = useRef<Group>(null)
  const place = () => {
    const id = demoState.strip?.anchor, o = id && demoState.scene?.config.objects[id]
    if (o && group.current) group.current.position.set(o.position[0], o.position[1] + 0.35, o.position[2])
  }
  useLayoutEffect(place, [])
  useFrame(place, -1) // before drei's Html reads it
  return <group ref={group}><Html zIndexRange={[28, 18]} style={{ pointerEvents: 'none' }}><CsiStrip/></Html></group>
}

export default function DemoScene3D() {
  const demo = useDemo()
  return <>
    {demo.beams.length > 0 && pathKinds.map(kind => <Beam key={kind} kind={kind}/>)}
    {demo.strip && <StripAnchor/>}
  </>
}
