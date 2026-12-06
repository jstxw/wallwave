import { Euler, Matrix3, Matrix4, Vector3 } from 'three'
import { localToWorld, type SceneConfig } from '../model'
import { wallParts } from '../propagation'

/**
 * Display settings for the waves in the air. These are for looks only: real 5.8 GHz Wi-Fi has a ~5.2 cm wavelength and
 * moves at the speed of light, so on screen the wave is stretched and slowed down until the wavefronts are readable.
 */
export const WAVE = {
  wavelength: 0.68,       // m on screen
  speed: 0.52,            // m/s on screen: one crest every ≈1.3 s
  handStrength: 0.45,     // the moving hand re-radiates this share of the wave that reaches it
  bodyStrength: 0.2,      // the torso re-radiates a weaker share
  panelReflection: 0.5,   // share bounced back by a floating panel edge
  panelTransmission: 0.8, // share that keeps going behind the panel
  panelReach: 3.2,        // m: the bounce fades over this distance into the room
  wallIndex: 2.5,         // refractive index: the wave slows inside the wall, so each wavefront kinks where it crosses
  wallLagBoost: 1.3,      // exaggerates that lag so the step is easy to see (capped below half a wavelength)
  wallSoft: 0.55,         // m: the wall's shadow softens near its ends and top (stands in for diffraction)
  wallSoftPieces: 0.22,   // m: the same for walls made of pieces, so a doorway stays clearly open
  wallReflection: 0.35,   // share bounced back off the wall's face
  // The room the waves fill: an ellipse in plan, from the floor up to a soft ceiling.
  center: [-0.3, 0] as const,
  radii: [9.5, 7.5] as const,
  floor: 0,
  ceiling: 3.0,
  edgeFade: 0.35,         // share of the ellipse radius used to fade out at the edges
  gain: 1.9,              // amplitude → visibility (strength 1 within ≈1 m of the transmitter)
  // Wavefront shells (rendering A): crests (and fainter troughs) per source, outermost first.
  shells: { tx: 11, hand: 4, mirror: 8, wallTx: 6, wallHand: 3 },
  // Ripple sheet (rendering B): a floating surface at antenna height.
  sheet: { y: 1.1, size: [17, 13.5] as const, segments: [220, 176] as const, height: 0.05 },
  // Floor layer under the shells (rendering A): the same field read in a slice at mid-room height, drawn faintly on the floor.
  floorLayer: { y: 0.03, height: 0.025, sliceY: 1.3 },
}
export const K = 2 * Math.PI / WAVE.wavelength
export const OMEGA = K * WAVE.speed
export const MAX_SOURCES = 6
export const MAX_REFLECTORS = 2
/** A wall can be up to this many boxes (an L-shape with a doorway is 4). */
export const MAX_WALL_BOXES = 8
/** Source slots: 0 transmitter, 1 hand, 2–3 transmitter mirrored in panel 0–1, 4–5 transmitter / hand mirrored in the wall. */
export const SLOT = { tx: 0, hand: 1, panel: 2, wallTx: 4, wallHand: 5 } as const
/** uSrcMeta.y for a source mirrored in the wall (panels use 0..MAX_REFLECTORS-1, real sources -1). */
export const WALL_MIRROR = 2

/**
 * Opening ripple (page load): one strong spherical shell grows from the point on the screen-centre ray at 1 m height,
 * so on screen it is a circle around the window centre that keeps pace with the shell's DOM wavefront
 * (introWaveRadius in src/shell/useIntroRipple.ts). The normal field fades in behind it, and everywhere by the end.
 */
export const INTRO = {
  amplitude: 1.3,    // shell strength relative to the transmitter's wave
  height: 1.0,       // m: origin height on the screen-centre ray
  reveal: 2.0,       // m behind the shell over which the normal field fades in
  width: 0.22,       // m, shell half-width at the start (it widens as it travels: + 2.5 % of the radius)
}
/** Live state of the opening shell (radius ≥ INTRO_DONE / 10 means finished; fill 0..1 reveals the whole field). */
export interface IntroShell { x: number; y: number; z: number; radius: number; amplitude: number; fill: number }
export const INTRO_DONE = 1e4

export interface Source3D { x: number; y: number; z: number; amplitude: number; phase: number }
/**
 * One solid box of the wall, in the wall's frame: centre, half sizes ordered thin / height / length, and whether its thin
 * side runs along the wall's z (a return wall) rather than its x. `lag` is the phase delay (rad) at normal incidence.
 */
export interface WallPiece { cx: number; cy: number; cz: number; thin: number; high: number; long: number; swap: boolean; lag: number }
/** The wall: its frame (position, world↔wall rotations) and its pieces (one for a plain wall). */
export interface WallBox { enabled: boolean; px: number; py: number; pz: number; inv: Matrix3; rot: Matrix3; pieces: WallPiece[]; mirror: number; transmission: number; soft: number }
/**
 * Wave sources (transmitter, moving hand), their mirror images in the wall's face (bounce-back; amplitude 0 when the
 * wall is off) and the wall. The hand and its image are updated in place every frame.
 */
export interface WaveScene { sources: [Source3D, Source3D]; images: [Source3D, Source3D]; wall: WallBox }

export const smoothstep = (e0: number, e1: number, x: number) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t) }

/** The wall's pieces in its own frame, from the same wallParts() the signal model uses. */
export function wallBox(config: SceneConfig): WallBox {
  const w = config.objects.wall
  const rot = new Matrix3().setFromMatrix4(new Matrix4().makeRotationFromEuler(new Euler(...w.rotation)))
  const inv = rot.clone().transpose()
  const origin = new Vector3(...w.position)
  const pieces = wallParts(w).slice(0, MAX_WALL_BOXES).map(part => {
    const c = new Vector3(...part.center).sub(origin).applyMatrix3(inv)
    const [dx, dy, dz] = part.dimensions, swap = dz < dx
    const thickness = Math.max(0.02, swap ? dz : dx)
    return {
      cx: c.x, cy: c.y, cz: c.z, thin: thickness / 2, high: dy / 2, long: (swap ? dx : dz) / 2, swap,
      // (n − 1)·thickness of extra path, exaggerated a little, kept under half a wavelength so the step reads as a lag.
      lag: K * Math.min(WAVE.wallLagBoost * (WAVE.wallIndex - 1) * thickness, 0.42 * WAVE.wavelength),
    }
  })
  // Waves bounce back off the biggest slab.
  let mirror = 0
  pieces.forEach((p, i) => { if (p.high * p.long > pieces[mirror].high * pieces[mirror].long) mirror = i })
  return {
    enabled: config.wall.enabled, px: w.position[0], py: w.position[1], pz: w.position[2], inv, rot, pieces, mirror,
    transmission: Math.pow(10, -config.wall.illustrativeLossDb / 20),
    soft: pieces.length > 1 ? WAVE.wallSoftPieces : WAVE.wallSoft,
  }
}

const la = new Vector3(), lb = new Vector3()
function toWall(x: number, y: number, z: number, wall: WallBox, out: Vector3) {
  const e = wall.inv.elements // column-major
  x -= wall.px; y -= wall.py; z -= wall.pz
  return out.set(e[0] * x + e[3] * y + e[6] * z, e[1] * x + e[4] * y + e[7] * z, e[2] * x + e[5] * y + e[8] * z)
}

const crossing = { w: 0, cos: 1 }
/**
 * How much the straight segment a→b (in the wall's frame) passes through one piece: a weight 0..1 (soft at its edges and
 * across its thickness) and |cos| of the incidence angle. Mirrors boxWeight() in waveShader.ts. Shared scratch result.
 */
function pieceCrossing(p: WallPiece, soft: number, ramp: number) {
  crossing.w = 0; crossing.cos = 1
  // Piece-local, thin axis first.
  const ax = p.swap ? la.z - p.cz : la.x - p.cx, ay = la.y - p.cy, az = p.swap ? la.x - p.cx : la.z - p.cz
  const bx = p.swap ? lb.z - p.cz : lb.x - p.cx, by = lb.y - p.cy, bz = p.swap ? lb.x - p.cx : lb.z - p.cz
  const past = -bx * Math.sign(ax) // how far b is beyond the piece's mid-plane, on the far side from a
  if (past <= 0) return crossing
  const t = ax / (ax - bx), cy = ay + (by - ay) * t, cz = az + (bz - az) * t
  crossing.w = smoothstep(0, ramp, past) * smoothstep(-soft, soft, p.high - Math.abs(cy)) * smoothstep(-soft, soft, p.long - Math.abs(cz))
  crossing.cos = Math.abs(bx - ax) / Math.max(Math.hypot(bx - ax, by - ay, bz - az), 1e-5)
  return crossing
}

const effect = { amp: 1, lag: 0 }
/**
 * Amplitude factor and extra phase for a straight leg through the wall: every piece it crosses dims and delays it, and a
 * doorway lets it through untouched. Mirrors wallEffect() in waveShader.ts. Shared scratch result.
 */
export function wallEffect(ax: number, ay: number, az: number, bx: number, by: number, bz: number, wall: WallBox) {
  effect.amp = 1; effect.lag = 0
  if (!wall.enabled) return effect
  toWall(ax, ay, az, wall, la); toWall(bx, by, bz, wall, lb)
  for (const p of wall.pieces) {
    const c = pieceCrossing(p, wall.soft, p.thin)
    if (c.w <= 0) continue
    effect.amp *= 1 + (wall.transmission - 1) * c.w
    effect.lag += c.w * Math.min(p.lag / Math.max(c.cos, 0.5), 0.45 * 2 * Math.PI)
  }
  return effect
}

const mirrored = new Vector3()
/** Mirror a real source in the face (on its own side) of the wall's biggest slab; amplitude 0 when the wall is off. */
function mirrorInWall(source: Source3D, wall: WallBox, out: Source3D) {
  const p = wall.pieces[wall.mirror]
  toWall(source.x, source.y, source.z, wall, mirrored)
  if (p.swap) { const thin = mirrored.z - p.cz; mirrored.z = p.cz + 2 * Math.sign(thin || 1) * p.thin - thin }
  else { const thin = mirrored.x - p.cx; mirrored.x = p.cx + 2 * Math.sign(thin || 1) * p.thin - thin }
  mirrored.applyMatrix3(wall.rot)
  out.x = wall.px + mirrored.x; out.y = wall.py + mirrored.y; out.z = wall.pz + mirrored.z
  out.amplitude = wall.enabled ? WAVE.wallReflection * source.amplitude : 0
  out.phase = source.phase + Math.PI // a denser medium flips the reflected wave
}

/** Transmitter antenna (as in propagation.ts), wall and the transmitter's image in it. updateHand() fills in the rest. */
export function waveScene(config: SceneConfig): WaveScene {
  const tx = localToWorld([0, 0.25, 0], config.objects.tx)
  const scene: WaveScene = {
    wall: wallBox(config),
    sources: [{ x: tx[0], y: tx[1], z: tx[2], amplitude: 1, phase: 0 }, { x: tx[0], y: tx[1], z: tx[2], amplitude: 0, phase: 0 }],
    images: [{ x: 0, y: 0, z: 0, amplitude: 0, phase: 0 }, { x: 0, y: 0, z: 0, amplitude: 0, phase: 0 }],
  }
  mirrorInWall(scene.sources[0], scene.wall, scene.images[0])
  return scene
}

/**
 * The moving hand re-radiates the part of the transmitter's wave that reaches it: weaker (spreading and the wall on the
 * way), and in step with the wave's arrival. `boost` (≥ 1) strengthens it for scripted sequences. Allocation-free.
 */
export function updateHand(scene: WaveScene, hand: Vector3, boost = 1) {
  const tx = scene.sources[0], s = scene.sources[1]
  const d = Math.hypot(hand.x - tx.x, hand.y - tx.y, hand.z - tx.z)
  const through = wallEffect(tx.x, tx.y, tx.z, hand.x, hand.y, hand.z, scene.wall)
  s.x = hand.x; s.y = hand.y; s.z = hand.z
  s.amplitude = WAVE.handStrength * through.amp / (1 + d) * boost
  s.phase = K * d + through.lag
  mirrorInWall(s, scene.wall, scene.images[1])
}

const field = { h: 0, env: 0 }
/**
 * Wave value (unnormalised) and envelope at (x, y, z) from the real sources, plus the opening shell while it runs.
 * Mirrors waveField() in waveShader.ts (without the panel bounce). Shared scratch result.
 */
export function fieldAt(x: number, y: number, z: number, time: number, scene: WaveScene, intro?: IntroShell) {
  field.h = 0; field.env = 0
  for (const s of scene.sources) {
    const e = wallEffect(s.x, s.y, s.z, x, y, z, scene.wall)
    const r = Math.hypot(x - s.x, y - s.y, z - s.z)
    const a = s.amplitude * e.amp / (1 + r) * smoothstep(0.05, 0.5, r)
    field.h += a * Math.cos(K * r - OMEGA * time + s.phase + e.lag)
    field.env += a
  }
  if (intro && intro.radius < INTRO_DONE / 10) {
    const r = Math.hypot(x - intro.x, y - intro.y, z - intro.z)
    const reveal = Math.max(intro.fill, 1 - smoothstep(intro.radius - INTRO.reveal, intro.radius + 0.3, r))
    field.h *= reveal; field.env *= reveal
    const u = (r - intro.radius) / (INTRO.width + 0.025 * intro.radius), g = Math.exp(-u * u)
    const a = intro.amplitude / Math.sqrt(1 + 0.25 * r) * smoothstep(0, 0.4, r)
    field.h += a * (1 - 2 * u * u) * g
    field.env += a * g
  }
  return field
}
