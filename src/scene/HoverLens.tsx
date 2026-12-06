import { useEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import { Glass } from 'glisse'
import { Vector3, type Camera, type PerspectiveCamera } from 'three'
import { localToWorld, type ObjectId, type SceneConfig, type Vec3 } from '../model'
import { glassEnabled } from '../ui/Surface'

/** Rough bounding sphere (local centre, radius in m) of what is drawn for each object. */
function bounds(id: ObjectId, config: SceneConfig): { center: Vec3; radius: number } {
  const o = config.objects[id]
  if (id === 'person') return { center: [0, 1.05, 0.1], radius: 1.12 }
  if (id === 'wall') return { center: [0, 0, 0], radius: Math.min(2.4, Math.hypot(...o.dimensions) / 2) }
  return { center: [0, 0.18, 0], radius: Math.max(0.55, Math.hypot(o.dimensions[0], o.dimensions[1] + 0.6, o.dimensions[2]) / 2) }
}

const centre = new Vector3()
const FADE_MS = 190
const MAX_PX = 380

/** Diameter in px of a sphere on screen: radius R at distance D spans f·R/√(D²−R²) px either side of its centre. */
function lensSize(camera: Camera, viewHeight: number, position: Vec3, radius: number) {
  const D = centre.set(position[0], position[1], position[2]).distanceTo(camera.position)
  const focal = viewHeight / 2 / Math.tan(((camera as PerspectiveCamera).fov ?? 42) * Math.PI / 360)
  return Math.min(MAX_PX, 2 * focal * radius / Math.sqrt(Math.max(D * D - radius * radius, 1e-3)) + 18)
}

/**
 * A clear liquid-glass lens over the hovered object: it magnifies the room a little and lights its rim. It never takes
 * the pointer, shows one object at a time, scales and fades in, and dissolves on leave. Slow machines (or glass off)
 * get a soft rim highlight instead.
 */
export function HoverLens({ target, config, portal, lowPerf, accent }: { target: ObjectId | null; config: SceneConfig; portal: RefObject<HTMLDivElement | null>; lowPerf: boolean; accent: string }) {
  const [shown, setShown] = useState<ObjectId | null>(null)
  const [on, setOn] = useState(false)
  useEffect(() => {
    if (target) {
      setShown(target)
      const frame = requestAnimationFrame(() => requestAnimationFrame(() => setOn(true)))
      return () => cancelAnimationFrame(frame)
    }
    setOn(false)
    const timer = window.setTimeout(() => setShown(null), FADE_MS + 20)
    return () => window.clearTimeout(timer)
  }, [target])

  const box = shown ? bounds(shown, config) : null
  const position = useMemo(() => shown && box ? localToWorld(box.center, config.objects[shown]) : null, [shown, box?.center[1], config.objects]) // eslint-disable-line react-hooks/exhaustive-deps
  const el = useRef<HTMLDivElement>(null)
  const { camera, size: view } = useThree()
  const initial = position && box ? lensSize(camera, view.height, position, box.radius) : 0
  const size = useRef(initial)
  // Follow the camera: the lens stays the size of the object's projected bounding sphere.
  useFrame(({ camera, size: view }) => {
    if (!position || !box || !el.current) return
    const px = lensSize(camera, view.height, position, box.radius)
    if (Math.abs(px - size.current) < 0.5) return
    size.current = px
    el.current.style.width = el.current.style.height = `${px.toFixed(1)}px`
  })
  if (!shown || !position) return null

  const look: CSSProperties = {
    width: initial, height: initial, borderRadius: '50%', pointerEvents: 'none',
    opacity: on ? 1 : 0, transform: `scale(${on ? 1 : 0.9})`, transition: `opacity ${FADE_MS}ms ease, transform ${FADE_MS}ms cubic-bezier(.2,.8,.2,1.2)`,
  }
  const glass = glassEnabled && !lowPerf
  return <Html portal={portal as RefObject<HTMLElement>} center position={position} zIndexRange={[6, 0]} style={{ pointerEvents: 'none' }}>
    {glass
      ? <Glass ref={el} variant="clear" className="object-lens" aria-hidden="true" style={{ ...look, '--lg-corner-shape': 'round', '--lg-glass-zoom': '1.1', '--lg-glass-depth': '0.6', '--lg-glass-bend': '1.2' } as CSSProperties}/>
      : <div ref={el} className="object-lens rim" aria-hidden="true" style={{ ...look, boxShadow: `inset 0 0 0 1.5px color-mix(in srgb, ${accent} 45%, transparent), 0 0 28px color-mix(in srgb, ${accent} 22%, transparent)` }}/>}
  </Html>
}
