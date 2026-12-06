import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Line } from '@react-three/drei'
import type { InterleavedBufferAttribute } from 'three'
import type { Line2 } from 'three-stdlib'
import type { PropagationPath } from '../propagation'
import type { AnimationClock } from './clock'

/**
 * A thin, quiet geometric path. The illustrative "reflected" path bends at the moving hand: that point follows the
 * animation clock every frame by editing the line's buffers in place (no React renders, no new buffers).
 */
export function PathLine({ path, color, opacity, clock }: { path: PropagationPath; color: string; opacity: number; clock: AnimationClock }) {
  const ref = useRef<Line2>(null)
  const viaHand = path.id === 'reflected' && !path.kind && path.points.length === 3
  const dashed = (path.wallCrossings ?? 0) > 0 || path.kind === 'transmitted'
  // Rebuild the line only when its fixed points change; the hand point is updated below.
  const fixed = viaHand ? [...path.points[0], ...path.points[2]].join(',') : path.points.flat().join(',')
  const points = useMemo(() => path.points, [fixed]) // eslint-disable-line react-hooks/exhaustive-deps
  const shown = useRef({ version: -1, geometry: null as unknown })
  useFrame(() => {
    const line = ref.current
    if (!viaHand || !line || (shown.current.version === clock.version && shown.current.geometry === line.geometry)) return
    shown.current.version = clock.version; shown.current.geometry = line.geometry
    const start = line.geometry.attributes.instanceStart as InterleavedBufferAttribute | undefined
    if (!start) return
    const s = start.data.array as Float32Array // per segment: start xyz, end xyz
    const h = clock.hand
    s[3] = s[6] = h.x; s[4] = s[7] = h.y; s[5] = s[8] = h.z
    start.data.needsUpdate = true
    const dist = line.geometry.attributes.instanceDistanceStart as InterleavedBufferAttribute | undefined
    if (dist) {
      const d = dist.data.array as Float32Array, a = Math.hypot(s[3] - s[0], s[4] - s[1], s[5] - s[2]), b = Math.hypot(s[9] - s[6], s[10] - s[7], s[11] - s[8])
      d[0] = 0; d[1] = a; d[2] = a; d[3] = a + b
      dist.data.needsUpdate = true
    }
  })
  return <Line ref={ref} points={points} color={color} lineWidth={1.1} transparent opacity={opacity} depthWrite={false} dashed={dashed} dashSize={0.12} gapSize={0.09} frustumCulled={false}/>
}
