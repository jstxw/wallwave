import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import { AdditiveBlending, BoxGeometry, CylinderGeometry, Quaternion, ShaderMaterial, SphereGeometry, Vector3, type Mesh, type MeshBasicMaterial, type MeshStandardMaterial } from 'three'
import type { SceneObject, Vec3 } from '../model'
import type { Palette } from '../palette'
import { demoState } from '../demo/store'
import type { AnimationClock } from './clock'
import { blending, type FieldUniforms } from './uniforms'
import { wallGlowFragment, wallGlowVertex } from './waveShader'

const UP = new Vector3(0, 1, 0)
const unitCylinder = new CylinderGeometry(1, 1, 1, 14)
const unitSphere = new SphereGeometry(1, 20, 14)

/** A rounded limb between two fixed points. */
function Limb({ a, b, radius, color }: { a: Vec3; b: Vec3; radius: number; color: string }) {
  const start = new Vector3(...a), end = new Vector3(...b), delta = end.clone().sub(start)
  const length = Math.max(0.001, delta.length())
  const q = new Quaternion().setFromUnitVectors(UP, delta.divideScalar(length))
  return <mesh position={start.add(end).multiplyScalar(0.5)} quaternion={q} castShadow>
    <capsuleGeometry args={[radius, length, 6, 14]}/><meshStandardMaterial color={color} roughness={0.55}/>
  </mesh>
}

const ta = new Vector3(), tb = new Vector3(), td = new Vector3()
function placeLimb(mesh: Mesh | null, a: Vec3, b: Vec3, radius: number) {
  if (!mesh) return
  ta.set(a[0], a[1], a[2]); tb.set(b[0], b[1], b[2]); td.subVectors(tb, ta)
  const length = Math.max(0.001, td.length())
  mesh.position.addVectors(ta, tb).multiplyScalar(0.5)
  mesh.quaternion.setFromUnitVectors(UP, td.divideScalar(length))
  mesh.scale.set(radius, length, radius)
}
function placeBall(mesh: Mesh | null, p: Vec3, radius: number) {
  if (!mesh) return
  mesh.position.set(p[0], p[1], p[2]); mesh.scale.setScalar(radius)
}

/** Arms follow the animation clock every frame without React renders (cylinders between ball joints). */
function Arms({ clock, body, joint }: { clock: AnimationClock; body: string; joint: string }) {
  const limbs = useRef<(Mesh | null)[]>([]), balls = useRef<(Mesh | null)[]>([])
  const shown = useRef(-1)
  useFrame(() => {
    if (shown.current === clock.version && limbs.current[0]) return
    shown.current = clock.version
    const { left, right } = clock.pose
    placeLimb(limbs.current[0], left[0], left[1], 0.055); placeLimb(limbs.current[1], left[1], left[2], 0.045)
    placeLimb(limbs.current[2], right[0], right[1], 0.055); placeLimb(limbs.current[3], right[1], right[2], 0.045)
    placeBall(balls.current[0], left[0], 0.07); placeBall(balls.current[1], left[1], 0.056); placeBall(balls.current[2], left[2], 0.065)
    placeBall(balls.current[3], right[0], 0.07); placeBall(balls.current[4], right[1], 0.056); placeBall(balls.current[5], right[2], 0.065)
  })
  return <>
    {[0, 1, 2, 3].map(i => <mesh key={`l${i}`} ref={m => { limbs.current[i] = m }} geometry={unitCylinder} castShadow><meshStandardMaterial color={body} roughness={0.55}/></mesh>)}
    {[0, 1, 2, 3, 4, 5].map(i => <mesh key={`b${i}`} ref={m => { balls.current[i] = m }} geometry={unitSphere} castShadow><meshStandardMaterial color={i % 3 === 2 ? joint : body} roughness={0.55}/></mesh>)}
  </>
}

/** A calm, neutral mannequin. Arm positions come from the same pose() the signal model uses. */
export function Person({ clock, palette }: { clock: AnimationClock; palette: Palette }) {
  const body = palette.person, joint = palette.personDark
  return <>
    <mesh position={[0, 1.89, 0]} castShadow><sphereGeometry args={[0.165, 24, 18]}/><meshStandardMaterial color={body} roughness={0.55}/></mesh>
    <Limb a={[0, 1.6, 0]} b={[0, 1.74, 0]} radius={0.055} color={joint}/>
    <mesh position={[0, 1.34, 0]} scale={[1.2, 1, 0.66]} castShadow><capsuleGeometry args={[0.19, 0.34, 8, 20]}/><meshStandardMaterial color={body} roughness={0.55}/></mesh>
    <mesh position={[0, 0.98, 0]} scale={[1.12, 0.62, 0.72]} castShadow><sphereGeometry args={[0.18, 20, 14]}/><meshStandardMaterial color={joint} roughness={0.6}/></mesh>
    {[-1, 1].map(side => <group key={side}>
      <Limb a={[side * 0.11, 0.95, 0]} b={[side * 0.13, 0.54, 0.03]} radius={0.072} color={body}/>
      <Limb a={[side * 0.13, 0.54, 0.03]} b={[side * 0.14, 0.12, 0]} radius={0.06} color={body}/>
      <mesh position={[side * 0.14, 0.045, 0.07]} rotation={[Math.PI / 2, 0, 0]} castShadow><capsuleGeometry args={[0.045, 0.17, 4, 10]}/><meshStandardMaterial color={joint} roughness={0.6}/></mesh>
    </group>)}
    <Arms clock={clock} body={body} joint={joint}/>
  </>
}

/** Scripted sequences: the receiver glows and pulses while it "reads" the signal (demoState.rxPulse). */
function ReceiverPulse({ body, color, size }: { body: { current: MeshStandardMaterial | null }; color: string; size: number }) {
  const halo = useRef<Mesh>(null), shown = useRef(-1)
  useFrame(() => {
    const pulse = demoState.active ? demoState.rxPulse : 0
    if (pulse === shown.current && pulse === 0) return
    shown.current = pulse
    const beat = pulse * (0.75 + 0.25 * Math.sin(demoState.clock * 9)) // on the sequence's clock: same live and in capture
    if (body.current) { body.current.emissive.set(color); body.current.emissiveIntensity = 0.9 * beat }
    if (halo.current) { halo.current.visible = pulse > 0.01; halo.current.scale.setScalar(size * (1 + 0.35 * beat)); (halo.current.material as MeshBasicMaterial).opacity = 0.35 * beat }
  })
  return <mesh ref={halo} visible={false} raycast={() => null}><sphereGeometry args={[1, 24, 16]}/><meshBasicMaterial color={color} transparent opacity={0} depthWrite={false} blending={AdditiveBlending}/></mesh>
}

/** Transmitter or receiver: a small rounded box with two antennas on a slim stand. */
export function Device({ id, object, palette }: { id: 'tx' | 'rx'; object: SceneObject; palette: Palette }) {
  const color = id === 'tx' ? palette.tx : palette.rx
  const [w, h, d] = object.dimensions, height = object.position[1]
  const stand = Math.max(0.01, height - h / 2)
  const body = useRef<MeshStandardMaterial>(null)
  return <>
    <RoundedBox args={[w, h, d]} radius={Math.min(0.05, h / 3)} smoothness={3} castShadow receiveShadow><meshStandardMaterial ref={body} color={color} roughness={0.42}/></RoundedBox>
    {id === 'rx' && <ReceiverPulse body={body} color={color} size={Math.max(w, h, d) * 0.9}/>}
    {[-1, 1].map(side => <group key={side}>
      <mesh position={[side * w * 0.34, h / 2 + 0.28, -d * 0.3]} rotation={[0, 0, side * -0.14]} castShadow><capsuleGeometry args={[0.022, 0.5, 4, 10]}/><meshStandardMaterial color={color} roughness={0.5}/></mesh>
      <mesh position={[side * 0.07, 0, d / 2 + 0.004]}><circleGeometry args={[0.018, 14]}/><meshBasicMaterial color="#ffffff"/></mesh>
    </group>)}
    <mesh position={[0, -h / 2 - stand / 2, 0]} castShadow><cylinderGeometry args={[0.02, 0.026, stand, 10]}/><meshStandardMaterial color={palette.wallEdge} roughness={0.5}/></mesh>
    <mesh position={[0, -height + 0.012, 0]} receiveShadow castShadow><cylinderGeometry args={[0.17, 0.19, 0.024, 32]}/><meshStandardMaterial color={palette.wallEdge} roughness={0.5}/></mesh>
  </>
}

/** One solid piece of the wall: frosted box, crisp edges, and the glow where wavefronts meet its big faces. */
function WallPieceBody({ position, dimensions, color, opacity, edge, edgeOpacity, glowMaterial }: { position: Vec3; dimensions: Vec3; color: string; opacity: number; edge: string; edgeOpacity: number; glowMaterial: ShaderMaterial }) {
  const box = useMemo(() => new BoxGeometry(...dimensions), [dimensions])
  useEffect(() => () => box.dispose(), [box])
  // The glow box is built thin side first, so its big faces are the ±x faces whatever way the piece runs.
  const swap = dimensions[2] < dimensions[0]
  const glow = useMemo(() => swap ? new BoxGeometry(dimensions[2] + 0.012, dimensions[1], dimensions[0]) : new BoxGeometry(dimensions[0] + 0.012, dimensions[1], dimensions[2]), [dimensions, swap])
  useEffect(() => () => glow.dispose(), [glow])
  return <group position={position}>
    <mesh receiveShadow geometry={box}><meshStandardMaterial color={color} transparent opacity={opacity} depthWrite={false} roughness={0.85}/></mesh>
    <mesh geometry={glow} material={glowMaterial} rotation={[0, swap ? Math.PI / 2 : 0, 0]} raycast={() => null} renderOrder={1}/>
    <lineSegments raycast={() => null}><edgesGeometry args={[box]}/><lineBasicMaterial color={edge} transparent opacity={edgeOpacity}/></lineSegments>
  </group>
}

const ORIGIN: Vec3 = [0, 0, 0]

/** A frosted partition (one box, or its pieces: an L-shape with a doorway); it lights up where each wavefront meets it. */
export function WallBody({ object, palette, dark, selected, uniforms }: { object: SceneObject; palette: Palette; dark: boolean; selected: boolean; uniforms: FieldUniforms }) {
  const glowMaterial = useMemo(() => new ShaderMaterial({ ...blending, vertexShader: wallGlowVertex, fragmentShader: wallGlowFragment, uniforms: { ...uniforms, uImpact: { value: 0.6 } } }), [uniforms])
  useEffect(() => () => glowMaterial.dispose(), [glowMaterial])
  useEffect(() => { glowMaterial.uniforms.uImpact.value = dark ? 0.6 : 0.5 }, [glowMaterial, dark])
  const pieces = object.segments?.length ? object.segments : [{ position: ORIGIN, dimensions: object.dimensions }]
  return <>{pieces.map((piece, i) => <WallPieceBody key={i} position={piece.position} dimensions={piece.dimensions} color={palette.wall} opacity={dark ? 0.3 : 0.34}
    edge={selected ? palette.selected : palette.wallEdge} edgeOpacity={selected ? 0.9 : 0.7} glowMaterial={glowMaterial}/>)}</>
}
