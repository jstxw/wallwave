import type { SceneConfig } from './model'
import type { PropagationResult } from './propagation'
export interface RTSettings { wallMaterial: 'plasterboard' | 'concrete' | 'glass' | 'wood'; maxDepth: number; samplesPerSource: number; seed: number; refraction: boolean; fieldProbes: boolean }
export const defaultRTSettings: RTSettings = { wallMaterial: 'plasterboard', maxDepth: 3, samplesPerSource: 10000, seed: 42, refraction: true, fieldProbes: true }
export function solverRequest(config: SceneConfig, settings: RTSettings) {
  // Static environment model: do not solve on animation frames, person movement, or wall visibility changes.
  const { tx, rx, wall } = config.objects
  return { scene: { version: config.version, frequencyGHz: config.frequencyGHz, objects: { tx, rx, wall }, wall: { enabled: config.wall.enabled } }, settings }
}
export function parseRTResult(value: unknown): PropagationResult {
  const r = value as PropagationResult
  if (!r || r.backend !== 'Sionna RT' || !Array.isArray(r.paths) || r.paths.length > 64) throw Error('Invalid Sionna RT response.')
  if (r.probes !== undefined && (!Array.isArray(r.probes) || r.probes.length > 9 || !r.probes.every(p => typeof p.id === 'string' && Array.isArray(p.position) && p.position.length === 3 && p.position.every(Number.isFinite)))) throw Error('Invalid field probes returned by Sionna RT.')
  for (const p of r.paths) {
    if (typeof p.id !== 'string' || !['direct', 'reflected', 'transmitted'].includes(p.kind ?? '') || !Array.isArray(p.points) || p.points.length < 2 || p.points.length > 7 || !p.points.every(v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)) || !Number.isFinite(p.lengthM) || p.lengthM <= 0 || !Number.isFinite(p.delayNs) || p.delayNs < 0 || !Number.isFinite(p.gainDb)) throw Error('Invalid path returned by Sionna RT.')
  }
  return r
}
