// Whether the user has moved the camera away from its default framing. The Scene sets it; the "Reset view" button only
// shows while it's true.
import { useSyncExternalStore } from 'react'

let moved = false
const listeners = new Set<() => void>()

export function setCameraMoved(value: boolean) {
  if (value === moved) return
  moved = value
  listeners.forEach(l => l())
}

export function useCameraMoved(): boolean {
  return useSyncExternalStore(fn => { listeners.add(fn); return () => { listeners.delete(fn) } }, () => moved)
}
