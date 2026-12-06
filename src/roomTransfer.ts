import { Euler, Vector3 } from 'three'
import type { SceneConfig, Vec3 } from './model'
import type { PropagationResult } from './propagation'
import type { RTSettings } from './sionna'

export interface RoomReference {
  scene: SceneConfig
  result: PropagationResult
  settings: RTSettings
  capturedAt: string
}

// Keep IDs, device roles, frequency and gesture pose; change the spatial domain.
export function moveToNewSpace(source: SceneConfig): SceneConfig {
  const target = structuredClone(source)
  target.preset = 'new-space'
  target.playing = false // Matched pose for the source/target comparison.
  const yaw = -0.45
  for (const object of Object.values(target.objects)) {
    const [x, y, z] = object.position
    object.position = new Vector3(x * 1.05, y, z * 1.25).applyEuler(new Euler(0, yaw, 0)).add(new Vector3(0.8, 0, -0.6)).toArray() as Vec3
    object.rotation[1] = Math.atan2(Math.sin(object.rotation[1] + yaw), Math.cos(object.rotation[1] + yaw))
  }
  const wall = target.objects.wall
  const oldHeight = wall.dimensions[1]
  wall.dimensions = [wall.dimensions[0] * 1.25, oldHeight + 0.3, wall.dimensions[2] * 1.15]
  // Multi-piece walls scale the same way. Heights stretch upward from the floor by one factor f, which in the wall's
  // frame (origin at its centre, bottom on the floor) means every y position and height scales by f.
  const f = (oldHeight + 0.3) / oldHeight
  wall.segments = wall.segments?.map(seg => ({
    position: [seg.position[0] * 1.25, seg.position[1] * f, seg.position[2] * 1.15],
    dimensions: [seg.dimensions[0] * 1.25, seg.dimensions[1] * f, seg.dimensions[2] * 1.15],
  }))
  wall.position[1] += 0.15 // Preserve the bottom of a vertical wall.
  return target
}

export function linkSummary(result: PropagationResult) {
  const link = result.paths.filter(p => !p.targetId || p.targetId === 'rx')
  const delays = link.map(p => p.delayNs)
  const gains = link.flatMap(p => p.gainDb === undefined ? [] : [p.gainDb])
  return { pathCount: link.length, earliestDelayNs: delays.length ? Math.min(...delays) : null, strongestGainDb: gains.length ? Math.max(...gains) : null }
}
