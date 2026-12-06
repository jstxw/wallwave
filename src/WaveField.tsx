import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { DoubleSide, FrontSide, InstancedBufferAttribute, InstancedBufferGeometry, PerspectiveCamera, PlaneGeometry, ShaderMaterial, Vector3 } from 'three'
import type { SceneConfig } from './model'
import type { Palette } from './palette'
import type { AnimationClock } from './scene/clock'
import { PanelTracker } from './scene/panels'
import { INTRO, INTRO_DONE, K, MAX_REFLECTORS, SLOT, updateHand, WALL_MIRROR, WAVE, wallEffect, waveScene, type IntroShell, type Source3D } from './scene/waveMath'
import { blending, type FieldUniforms } from './scene/uniforms'
import { demoState } from './demo/store'
import { sheetFragment, sheetVertex, shellFragment, shellVertex } from './scene/waveShader'
import { introProgress, introState } from './ui/intro'
import { introWaveRadius } from './shell/useIntroRipple'

/** A (default): wavefront shells. B: a floating ripple sheet, with ?waves=sheet in the URL. */
export const waveMode: 'shells' | 'sheet' = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('waves') === 'sheet' ? 'sheet' : 'shells'

const ray = new Vector3()

/** Instances for rendering A, outermost first per source so they draw back to front. */
function shellGeometry() {
  const base = new PlaneGeometry(1, 1, 96, 32)
  const g = new InstancedBufferGeometry()
  g.index = base.index
  g.setAttribute('position', base.attributes.position)
  g.setAttribute('uv', base.attributes.uv)
  const list: number[] = [-1, 0, 0, 1] // the opening shell
  const { tx, hand, mirror, wallTx, wallHand } = WAVE.shells
  for (const slot of [SLOT.panel, SLOT.panel + 1]) for (let j = 0; j < mirror; j++) list.push(slot, j, 0, mirror) // bounces off the panels
  for (let j = 0; j < wallTx; j++) list.push(SLOT.wallTx, j, 0, wallTx) // bounce back off the wall
  for (let j = 0; j < wallHand; j++) list.push(SLOT.wallHand, j, 0, wallHand)
  for (let j = 0; j < tx; j++) list.push(SLOT.tx, j, 1, tx, SLOT.tx, j, 0, tx) // transmitter: trough, crest
  for (let j = 0; j < hand; j++) list.push(SLOT.hand, j, 0, hand) // the moving hand
  g.setAttribute('aShell', new InstancedBufferAttribute(new Float32Array(list), 4))
  g.instanceCount = list.length / 4
  base.dispose()
  return g
}

/** Mix two #rrggbb colours in sRGB, t = share of b. */
function mixHex(a: string, b: string, t: number) {
  const ca = parseInt(a.slice(1), 16), cb = parseInt(b.slice(1), 16)
  const ch = (shift: number) => Math.round(((ca >> shift) & 255) * (1 - t) + ((cb >> shift) & 255) * t)
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`
}

/** A source mirrored in the wall's face: its shells start where they reach the face. */
function setWallImage(u: FieldUniforms, slot: number, image: Source3D, real: Source3D, lowPerf: boolean) {
  const gap = Math.hypot(image.x - real.x, image.y - real.y, image.z - real.z) / 2 // the real source's distance to the face
  u.uSrc.value[slot].set(image.x, image.y, image.z, lowPerf ? 0 : image.amplitude)
  u.uSrcMeta.value[slot].set(image.phase, WALL_MIRROR, Math.max(0, Math.floor(gap / WAVE.wavelength) - 1), 0)
  u.uSrcReal.value[slot].set(real.x, real.y, real.z)
}

/**
 * Wi-Fi waves in the air. Wavefronts spread from the transmitter, re-radiate from the moving hand, dim and slow down
 * through the wall and bounce off the floating panels (elements marked `data-wave-reflector`). One draw call; the wave
 * maths runs on the GPU and is mirrored on the CPU for the panels' `--wave-hit` and `wavehit` events.
 * Time comes from the scene's animation clock, so pausing freezes the waves.
 */
export default function WaveField({ config, clock, palette, dark, lowPerf, uniforms }: { config: SceneConfig; clock: AnimationClock; palette: Palette; dark: boolean; lowPerf: boolean; uniforms: FieldUniforms }) {
  const geometry = useMemo(() => {
    if (waveMode === 'shells') return shellGeometry()
    const g = new PlaneGeometry(WAVE.sheet.size[0], WAVE.sheet.size[1], WAVE.sheet.segments[0], WAVE.sheet.segments[1])
    g.rotateX(-Math.PI / 2)
    return g
  }, [])
  // Rendering A also draws a faint floor layer: the 2D interference map (transmitter, hand, body, wall) under the shells.
  const floorGeometry = useMemo(() => {
    if (waveMode !== 'shells') return null
    const g = new PlaneGeometry(WAVE.sheet.size[0], WAVE.sheet.size[1], WAVE.sheet.segments[0], WAVE.sheet.segments[1])
    g.rotateX(-Math.PI / 2)
    return g
  }, [])
  const floorMaterial = useMemo(() => waveMode !== 'shells' ? null : new ShaderMaterial({ ...blending, side: DoubleSide, vertexShader: sheetVertex, fragmentShader: sheetFragment, uniforms: { ...uniforms, uFlat: { value: 1 }, uHeight: { value: WAVE.floorLayer.height }, uBaseAlpha: { value: 0.03 }, uBandAlpha: { value: 0.3 }, uSpec: { value: 0.25 } } }), [uniforms])
  useEffect(() => () => { floorGeometry?.dispose(); floorMaterial?.dispose() }, [floorGeometry, floorMaterial])
  const material = useMemo(() => waveMode === 'shells'
    ? new ShaderMaterial({ ...blending, side: FrontSide, vertexShader: shellVertex, fragmentShader: shellFragment, uniforms: { ...uniforms, uFaceAlpha: { value: 0.02 }, uRimAlpha: { value: 0.6 }, uRimPower: { value: 4 }, uSpec: { value: 0.25 } } })
    : new ShaderMaterial({ ...blending, side: DoubleSide, vertexShader: sheetVertex, fragmentShader: sheetFragment, uniforms: { ...uniforms, uHeight: { value: WAVE.sheet.height }, uBaseAlpha: { value: 0.05 }, uBandAlpha: { value: 0.5 }, uSpec: { value: 0.5 } } }), [uniforms])
  useEffect(() => () => { geometry.dispose(); material.dispose() }, [geometry, material])

  // Theme: soft tinted glass in light mode, a soft glow in dark mode.
  useEffect(() => {
    const u = material.uniforms
    u.uCrest.value.set(palette.waveCrest)
    u.uTrough.value.set(palette.waveTrough)
    u.uSheen.value.set(dark ? '#d7e2ff' : '#ffffff')
    u.uGlow.value = dark ? 0.6 : 0
    u.uEcho.value.set(mixHex(palette.waveCrest, palette.tx, 0.38))
    if (waveMode === 'shells') { u.uFaceAlpha.value = dark ? 0.025 : 0.022; u.uRimAlpha.value = dark ? 0.7 : 0.7; u.uSpec.value = dark ? 0.2 : 0.3 }
    else { u.uBaseAlpha.value = dark ? 0.05 : 0.045; u.uBandAlpha.value = dark ? 0.5 : 0.45 }
    if (floorMaterial) { floorMaterial.uniforms.uBaseAlpha.value = dark ? 0.035 : 0.03; floorMaterial.uniforms.uBandAlpha.value = dark ? 0.34 : 0.3 }
  }, [material, floorMaterial, palette, dark])
  useEffect(() => { uniforms.uLow.value = lowPerf ? 1 : 0 }, [uniforms, lowPerf])

  // Transmitter and wall change only with the scene; the hand source is updated every frame.
  const scene = useMemo(() => waveScene(config), [config.objects, config.wall]) // eslint-disable-line react-hooks/exhaustive-deps
  const wallVisible = config.wall.visible
  const tracker = useMemo(() => new PanelTracker(), [])
  useEffect(() => () => tracker.dispose(), [tracker])
  useEffect(() => { if (!config.playing) tracker.rest() }, [config.playing, tracker])
  const motion = useRef({ x: 0, y: 0, z: 0, time: Number.NaN, speed: 0 })
  const intro = useRef<IntroShell & { started: boolean }>({ started: false, x: 0, y: 0, z: 0, radius: INTRO_DONE, amplitude: 0, fill: 1 })

  useFrame(state => {
    const u = uniforms, camera = state.camera
    camera.updateMatrixWorld()
    u.uViewProj.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    const time = clock.time
    u.uTime.value = time
    const disturbance = demoState.active ? demoState.disturbance : 0
    updateHand(scene, clock.hand)
    u.uDisturb.value = disturbance
    u.uDisturbFront.value = demoState.active ? demoState.disturbanceFront : 0
    // How fast the hand moves (smoothed): a moving gesture churns the wavefronts, a still hand calms them.
    const m = motion.current, hand3 = clock.hand
    if (Number.isNaN(m.time)) { m.x = hand3.x; m.y = hand3.y; m.z = hand3.z; m.time = time }
    const dt = time - m.time
    if (Math.abs(dt) > 1e-4) {
      const speed = Math.hypot(hand3.x - m.x, hand3.y - m.y, hand3.z - m.z) / Math.abs(dt)
      m.speed += (Math.min(speed, 2) - m.speed) * (1 - Math.exp(-Math.abs(dt) / 0.25))
      m.x = hand3.x; m.y = hand3.y; m.z = hand3.z; m.time = time
    }
    u.uWrinkle.value = Math.min(1, m.speed / 0.55)
    // The torso: a weak scatterer, and a body that shades the wave behind it.
    const person = config.objects.person, txs = scene.sources[0]
    const bx = person.position[0], by = person.position[1] + 1.3, bz = person.position[2]
    const bd = Math.hypot(bx - txs.x, by - txs.y, bz - txs.z)
    const via = wallEffect(txs.x, txs.y, txs.z, bx, by, bz, scene.wall)
    u.uBody.value.set(bx, by, bz, WAVE.bodyStrength * via.amp / (1 + bd))
    u.uBodyPhase.value = K * bd + via.lag
    u.uPerson.value.set(bx, bz, 0.3, person.position[1] + 1.9)
    // The floor layer uses 2D spreading (1/√(1+r), like ripples on a pond): re-scale the hand and torso to match.
    u.uFlatBoost.value.set(Math.sqrt(1 + Math.hypot(hand3.x - txs.x, hand3.y - txs.y, hand3.z - txs.z)), Math.sqrt(1 + bd))

    // Opening ripple, on wall-clock time (independent of play/pause): nothing shows while the page waits to be ready,
    // then one shell spreads out and the normal field fades in behind it.
    const ring = intro.current, now = performance.now(), phase = introState(now), progress = introProgress(now)
    if (phase === 'waiting') { ring.radius = 0; ring.amplitude = 0; ring.fill = 0 }
    else if (phase === 'playing') {
      if (!ring.started) {
        // Origin: on the screen-centre ray at 1 m height, so the shell is a circle around the window centre.
        ring.started = true
        ray.set(0, 0, 0.5).unproject(camera).sub(camera.position)
        const t = ray.y < -1e-4 ? (INTRO.height - camera.position.y) / ray.y : 0
        ring.x = camera.position.x + ray.x * t; ring.y = INTRO.height; ring.z = camera.position.z + ray.z * t
      }
      // Keep pace with the DOM wavefront: a sphere of radius R at distance D shows as a circle of f·R/√(D²−R²) px.
      const focal = state.size.height / 2 / Math.tan(((camera as PerspectiveCamera).fov ?? 42) * Math.PI / 360)
      const px = introWaveRadius(progress), D = Math.hypot(camera.position.x - ring.x, camera.position.y - ring.y, camera.position.z - ring.z)
      ring.radius = px * D / Math.sqrt(focal * focal + px * px)
      ring.amplitude = INTRO.amplitude * Math.min(1, progress / 0.05) * (1 - Math.max(0, (progress - 0.6) / 0.4) ** 2)
      ring.fill = Math.min(1, Math.max(0, (progress - 0.75) / 0.25)) ** 2
    } else { ring.radius = INTRO_DONE; ring.amplitude = 0; ring.fill = 1 }
    u.uIntro.value.set(ring.x, ring.y, ring.z, ring.radius)
    u.uIntroAmp.value = ring.amplitude
    u.uIntroFill.value = ring.fill

    const { sources, wall } = scene
    u.uWallPos.value.set(wall.px, wall.py, wall.pz)
    u.uWallInv.value.copy(wall.inv)
    u.uBoxCount.value = wall.pieces.length
    u.uMirrorBox.value = wall.mirror
    for (let i = 0; i < wall.pieces.length; i++) {
      const piece = wall.pieces[i]
      u.uBoxC.value[i].set(piece.cx, piece.cy, piece.cz, piece.swap ? 1 : 0)
      u.uBoxH.value[i].set(piece.thin, piece.high, piece.long, piece.lag)
    }
    u.uWallParams.value.set(wall.enabled ? 1 : 0, wall.transmission, 0, wall.soft)
    u.uWallVeil.value = wallVisible ? (dark ? 0.35 : 0.45) : 0

    // Panels: --wave-hit, crest events, and the two largest panels as mirrors.
    tracker.update(camera, state.gl.domElement, scene, time, clock.playing, ring, phase === 'done')
    // Slots (SLOT): transmitter, hand, the transmitter mirrored in panel 0–1, transmitter and hand mirrored in the wall.
    // Amplitude 0 where there is no bounce.
    const tx = sources[0], hand = sources[1]
    u.uSrc.value[SLOT.tx].set(tx.x, tx.y, tx.z, tx.amplitude); u.uSrcMeta.value[SLOT.tx].set(tx.phase, -1, 0, 0); u.uSrcReal.value[SLOT.tx].set(tx.x, tx.y, tx.z)
    u.uSrc.value[SLOT.hand].set(hand.x, hand.y, hand.z, hand.amplitude); u.uSrcMeta.value[SLOT.hand].set(hand.phase, -1, 0, 0); u.uSrcReal.value[SLOT.hand].set(hand.x, hand.y, hand.z)
    setWallImage(u, SLOT.wallTx, scene.images[0], tx, lowPerf)
    setWallImage(u, SLOT.wallHand, scene.images[1], hand, lowPerf)
    for (let i = 0; i < MAX_REFLECTORS; i++) {
      const p = tracker.mirrors[i], slot = SLOT.panel + i
      u.uRefParams.value[i].set(p ? 1 : 0, WAVE.panelReflection, 0, 0)
      const side = p ? tx.x * p.nx + tx.y * p.ny + tx.z * p.nz - p.d : 0
      if (!p || side <= 0.05 || lowPerf) { u.uSrc.value[slot].set(0, 0, 0, 0); u.uSrcMeta.value[slot].set(0, i, 0, 0); continue }
      u.uRefPlane.value[i].set(p.nx, p.ny, p.nz, p.d)
      u.uRefEdge.value[i].set(p.e0x, p.e0y, p.e1x, p.e1y)
      u.uSrc.value[slot].set(tx.x - 2 * side * p.nx, tx.y - 2 * side * p.ny, tx.z - 2 * side * p.nz, tx.amplitude)
      u.uSrcMeta.value[slot].set(tx.phase, i, Math.max(0, Math.floor(side / WAVE.wavelength) - 1), 0)
      u.uSrcReal.value[slot].set(tx.x, tx.y, tx.z)
    }
  })

  return waveMode === 'shells'
    ? <>
      <mesh geometry={geometry} material={material} raycast={() => null} frustumCulled={false} renderOrder={1}/>
      {floorGeometry && floorMaterial && <mesh geometry={floorGeometry} material={floorMaterial} position={[WAVE.center[0], WAVE.floorLayer.y, WAVE.center[1]]} raycast={() => null} frustumCulled={false}/>}
    </>
    : <mesh geometry={geometry} material={material} position={[WAVE.center[0], WAVE.sheet.y, WAVE.center[1]]} raycast={() => null} frustumCulled={false} renderOrder={1}/>
}
