import { useEffect, useMemo, useRef, type RefObject, type Dispatch, type SetStateAction } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Grid, Html, Line, OrbitControls, TransformControls } from '@react-three/drei'
import { BoxGeometry, Group, InstancedMesh, Object3D, Quaternion, Vector3 } from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { names, pose, type ObjectId, type SceneConfig, type Vec3 } from './model'
import { type PropagationPath } from './propagation'

function Segment({ a, b, radius = 0.07, color = '#63dcaa' }: { a: Vec3; b: Vec3; radius?: number; color?: string }) {
  const start = new Vector3(...a), end = new Vector3(...b), delta = end.clone().sub(start)
  const mid = start.add(end).multiplyScalar(0.5)
  const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), delta.clone().normalize())
  return <mesh position={mid} quaternion={q} castShadow><cylinderGeometry args={[radius, radius, delta.length(), 12]}/><meshStandardMaterial color={color} roughness={0.6}/></mesh>
}
function Joint({ position, radius = 0.095 }: { position: Vec3; radius?: number }) { return <mesh position={position} castShadow><sphereGeometry args={[radius, 16, 12]}/><meshStandardMaterial color="#a0efd0" roughness={0.5}/></mesh> }
function Person({ config }: { config: SceneConfig }) {
  const p = pose(config.gesture, config.animationTime)
  return <>
    <mesh position={[0, 1.9, 0]} castShadow><sphereGeometry args={[0.19, 24, 20]}/><meshStandardMaterial color="#70dfae"/></mesh>
    <Segment a={[0, 1.7, 0]} b={[0, 1.55, 0]} radius={0.09}/>
    <mesh position={[0, 1.35, 0]} castShadow><boxGeometry args={[0.48, 0.56, 0.25]}/><meshStandardMaterial color="#49b98b" roughness={0.7}/></mesh>
    <mesh position={[0, 1.01, 0]} castShadow><boxGeometry args={[0.38, 0.2, 0.25]}/><meshStandardMaterial color="#286f5b"/></mesh>
    {[-1, 1].map(side => <group key={side}><Segment a={[side * 0.15, 1, 0]} b={[side * 0.18, 0.55, 0.035]} radius={0.09}/><Joint position={[side * 0.18, 0.55, 0.035]} radius={0.08}/><Segment a={[side * 0.18, 0.55, 0.035]} b={[side * 0.2, 0.12, 0]} radius={0.07}/><mesh position={[side * 0.2, 0.08, 0.08]} castShadow><boxGeometry args={[0.18, 0.13, 0.32]}/><meshStandardMaterial color="#286f5b"/></mesh></group>)}
    {[p.left, p.right].map((arm, i) => <group key={i}><Segment a={arm[0]} b={arm[1]}/><Segment a={arm[1]} b={arm[2]} radius={0.06}/>{arm.map((joint, j) => <Joint key={j} position={joint} radius={j === 2 ? 0.085 : 0.07}/>)}</group>)}
  </>
}
function Device({ id, config }: { id: 'tx' | 'rx'; config: SceneConfig }) {
  const color = id === 'tx' ? '#f06565' : '#5ba4fa'
  const dimensions = config.objects[id].dimensions
  return <>
    <mesh castShadow><boxGeometry args={dimensions}/><meshStandardMaterial color={color} metalness={0.35} roughness={0.45}/></mesh>
    {[-1, 1].map(side => <group key={side}><mesh position={[side * dimensions[0] * 0.35, 0.36, -0.16]} rotation={[0, 0, side * -0.15]} castShadow><cylinderGeometry args={[0.025, 0.04, 0.65, 12]}/><meshStandardMaterial color={color}/></mesh><mesh position={[side * 0.1, 0, dimensions[2] / 2 + 0.01]}><sphereGeometry args={[0.025, 8, 8]}/><meshBasicMaterial color="#caffee"/></mesh></group>)}
    <mesh position={[0, -config.objects[id].position[1] / 2 - 0.1, 0]}><cylinderGeometry args={[0.025, 0.025, Math.max(0.01, config.objects[id].position[1] - 0.2), 8]}/><meshStandardMaterial color="#465363"/></mesh>
  </>
}
function Pulses({ path, time, count }: { path: PropagationPath; time: number; count: number }) {
  const dots = useRef<InstancedMesh>(null), rings = useRef<InstancedMesh>(null)
  const dummy = useMemo(() => new Object3D(), [])
  const segments = useMemo(() => path.points.slice(1).map((point, i) => {
    const a = new Vector3(...path.points[i]), b = new Vector3(...point)
    const direction = b.clone().sub(a), length = direction.length()
    return { a, b, length, orientation: new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), direction.normalize()) }
  }), [path.points])
  useFrame(() => {
    for (let index = 0; index < count; index++) {
      let remaining = ((time * 0.22 + index / count) % 1) * path.lengthM
      for (let j = 0; j < segments.length; j++) {
        const segment = segments[j]
        if (remaining <= segment.length || j === segments.length - 1) {
          dummy.position.copy(segment.a).lerp(segment.b, segment.length ? remaining / segment.length : 0)
          dummy.quaternion.copy(segment.orientation)
          dummy.updateMatrix()
          dots.current?.setMatrixAt(index, dummy.matrix)
          rings.current?.setMatrixAt(index, dummy.matrix)
          break
        }
        remaining -= segment.length
      }
    }
    if (dots.current) dots.current.instanceMatrix.needsUpdate = true
    if (rings.current) rings.current.instanceMatrix.needsUpdate = true
  })
  const color = path.kind === 'transmitted' ? '#ffd28c' : (path.kind === 'direct' || path.id === 'direct') ? '#b8f5ff' : '#e1ceff'
  return <>
    <instancedMesh ref={dots} args={[undefined, undefined, count]} frustumCulled={false}><sphereGeometry args={[0.04, 8, 6]}/><meshBasicMaterial color={color} toneMapped={false}/></instancedMesh>
    <instancedMesh ref={rings} args={[undefined, undefined, count]} frustumCulled={false}><ringGeometry args={[0.095, 0.11, 16]}/><meshBasicMaterial color={color} transparent opacity={0.55} depthWrite={false} side={2}/></instancedMesh>
  </>
}
function Camera({ reset }: { reset: number }) {
  const controls = useRef<OrbitControlsImpl>(null)
  const { camera, size } = useThree()
  useEffect(() => { camera.position.set(10, 8.5, 12).multiplyScalar(Math.max(1, 1.2 / (size.width / size.height))); controls.current?.target.set(-0.2, 0.6, 0); controls.current?.update() }, [reset, camera, size.width, size.height])
  return <OrbitControls ref={controls} makeDefault minDistance={4} maxDistance={28} maxPolarAngle={Math.PI / 2.02} enableDamping/>
}
function Ticker({ config, setConfig }: { config: SceneConfig; setConfig: Dispatch<SetStateAction<SceneConfig>> }) {
  const elapsed = useRef(0)
  useFrame((_, delta) => { if (!config.playing) { elapsed.current = 0; return } elapsed.current += Math.min(delta, 0.1); if (elapsed.current >= 1 / 30) { const dt = elapsed.current; elapsed.current = 0; setConfig(c => ({ ...c, animationTime: c.animationTime + dt })) } })
  return null
}
function Movable({ id, config, selected, select, dragging, setConfig, portal }: { portal: RefObject<HTMLDivElement | null>; id: ObjectId; config: SceneConfig; selected: ObjectId; select: (id: ObjectId) => void; dragging: boolean; setConfig: Dispatch<SetStateAction<SceneConfig>> }) {
  const ref = useRef<Group>(null), obj = config.objects[id]
  const box = useMemo(() => new BoxGeometry(...obj.dimensions), [obj.dimensions])
  useEffect(() => () => box.dispose(), [box])
  const content = <group ref={ref} position={obj.position} rotation={obj.rotation} onClick={e => { e.stopPropagation(); select(id) }}>
    {id === 'person' ? <Person config={config}/> : id === 'wall' ? <>
      <mesh castShadow receiveShadow><boxGeometry args={obj.dimensions}/><meshStandardMaterial color="#617789" transparent opacity={0.28} depthWrite={false} roughness={0.8}/></mesh>
      <lineSegments><edgesGeometry args={[box]}/><lineBasicMaterial color="#647d91" transparent opacity={0.65}/></lineSegments>
    </> : <Device id={id} config={config}/>}
    <Html portal={portal as RefObject<HTMLElement>} center position={[0, id === 'person' ? 2.5 : id === 'wall' ? obj.dimensions[1] / 2 + 0.35 : 1, id === 'wall' ? -obj.dimensions[2] / 2 + 0.3 : 0]} zIndexRange={[20, 0]}><button className={`object-label ${id} ${selected === id ? 'selected' : ''}`} onClick={() => select(id)}><i/>{id === 'tx' ? 'TX · ' : id === 'rx' ? 'RX · ' : ''}{names[id]}</button></Html>
    {id !== 'wall' && <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -obj.position[1] + 0.015, 0]}><ringGeometry args={[id === 'person' ? 0.58 : 0.48, id === 'person' ? 0.6 : 0.5, 64]}/><meshBasicMaterial color={selected === id ? '#e4f1fa' : id === 'tx' ? '#b04c55' : id === 'rx' ? '#427cb6' : '#3d916f'} transparent opacity={0.6}/></mesh>}
  </group>
  if (id === 'wall' && !config.wall.visible) return null
  return <>{content}{dragging && selected === id && <TransformControls object={ref as React.RefObject<Group>} mode="translate" onMouseUp={() => { if (!ref.current) return; const position = ref.current.position.toArray() as Vec3; setConfig(c => ({ ...c, objects: { ...c.objects, [id]: { ...c.objects[id], position } } })) }} onObjectChange={() => { if (!ref.current) return; const position = ref.current.position.toArray() as Vec3; setConfig(c => ({ ...c, objects: { ...c.objects, [id]: { ...c.objects[id], position } } })) }}/>}</>
}
export default function Scene({ config, setConfig, selected, select, cameraReset, dragging, paths, probes, waveDensity }: { probes: { id: string; position: Vec3 }[]; waveDensity: number; paths: PropagationPath[]; config: SceneConfig; setConfig: Dispatch<SetStateAction<SceneConfig>>; selected: ObjectId; select: (id: ObjectId) => void; cameraReset: number; dragging: boolean }) {
  const portal = useRef<HTMLDivElement>(null)
  return <div ref={portal} className="scene-canvas"><Canvas shadows camera={{ position: [10, 8.5, 12], fov: 42 }} dpr={[1, 2]} gl={{ antialias: true }}>
    <color attach="background" args={['#101820']}/><fog attach="fog" args={['#101820', 23, 45]}/>
    <ambientLight intensity={0.9}/><hemisphereLight args={['#b5d5ee', '#283244', 1.4]}/><directionalLight position={[3, 10, 5]} intensity={2.2} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-9} shadow-camera-right={9} shadow-camera-top={9} shadow-camera-bottom={-9} shadow-bias={-0.001}/>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.025, 0]} receiveShadow><planeGeometry args={[100, 100]}/><meshStandardMaterial color="#141e28" roughness={1}/></mesh>
    <Grid position={[0, 0, 0]} args={[24, 24]} cellSize={0.5} cellThickness={0.5} cellColor="#253442" sectionSize={2} sectionThickness={0.8} sectionColor="#364b5c" fadeDistance={28} infiniteGrid/>
    <Line points={[[-6, 0.015, -4.6], [6, 0.015, -4.6], [6, 0.015, 4.6], [-6, 0.015, 4.6], [-6, 0.015, -4.6]]} color="#536777" lineWidth={1}/>
    {(Object.keys(config.objects) as ObjectId[]).map(id => <Movable key={id} id={id} portal={portal} config={config} setConfig={setConfig} selected={selected} select={select} dragging={dragging}/>)}
    {paths.map(path => <group key={path.id}><Line points={path.points} color={path.kind === 'transmitted' ? '#ffc074' : (path.kind === 'direct' || path.id === 'direct') ? '#58d9ed' : '#b497f7'} lineWidth={2} dashed={(path.wallCrossings ?? 0) > 0 || path.kind === 'transmitted'} dashSize={0.16} gapSize={0.08}/><Pulses key={waveDensity} path={path} time={config.animationTime} count={waveDensity}/></group>)}
    <Html portal={portal as RefObject<HTMLElement>} position={[-3.5, 0.03, 4.0]} center zIndexRange={[1, 0]}><div className="floor-label">AREA A <span>RADIO SPACE</span></div></Html><Html portal={portal as RefObject<HTMLElement>} position={[3.2, 0.03, 4.0]} center zIndexRange={[1, 0]}><div className="floor-label">AREA B <span>SUBJECT SPACE</span></div></Html>
    {probes.map(probe => <mesh key={probe.id} position={probe.position}><octahedronGeometry args={[0.095]}/><meshBasicMaterial color="#ffc074" wireframe/></mesh>)}
    {probes.length > 0 && <Html portal={portal as RefObject<HTMLElement>} position={[probes[probes.length - 1].position[0], probes[probes.length - 1].position[1] + 0.4, probes[probes.length - 1].position[2]]} center zIndexRange={[15, 0]}><span className="probe-label">FIELD PROBES · VIRTUAL RECEIVERS</span></Html>}
    <Camera reset={cameraReset}/><Ticker config={config} setConfig={setConfig}/>
  </Canvas></div>
}
