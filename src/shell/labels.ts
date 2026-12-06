import type { PropagationPath, PropagationResult } from '../propagation'

/** Plain names for the two signal models. */
export const modelNames: Record<PropagationResult['backend'], string> = {
  'Illustrative propagation': 'Simple model',
  'Sionna RT': 'Sionna ray tracing',
}

/** "clear", "through 1 wall", "through 2 walls". */
export function crossingText(count = 0) {
  return count === 0 ? 'clear' : `through ${count} ${count === 1 ? 'wall' : 'walls'}`
}

/** A short, sentence-case name for a path from either model. */
export function pathName(path: PropagationPath) {
  if (!path.label) return path.id === 'direct' ? 'Direct' : 'Bounce off hand'
  if (path.label === 'Line of sight') return 'Direct'
  const text = path.label.replace(/ specular reflection/g, ' bounce').replace(/ transmission/g, ' pass-through')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Which colour family a path belongs to. */
export function pathKind(path: PropagationPath): 'direct' | 'reflected' | 'transmitted' {
  return path.kind ?? (path.id === 'direct' ? 'direct' : 'reflected')
}

export function download(data: unknown, filename: string) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
