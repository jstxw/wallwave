import { useEffect, useState } from 'react'
import type { SceneConfig } from './model'
import { illustrative, type PropagationResult } from './propagation'
import { parseRTResult, solverRequest, type RTSettings } from './sionna'
export type BackendMode = 'illustrative' | 'sionna'
export function usePropagation(config: SceneConfig, mode: BackendMode, settings: RTSettings) {
  const key = JSON.stringify(solverRequest(config, settings))
  const [retry, setRetry] = useState(0)
  const [state, setState] = useState<{ key: string; status: 'loading' | 'ready' | 'error'; result?: PropagationResult; error?: string }>({ key: '', status: 'loading' })
  useEffect(() => {
    if (mode !== 'sionna') return
    const controller = new AbortController()
    let cancelled = false
    setState({ key, status: 'loading' })
    const timer = window.setTimeout(async () => {
      const timeout = window.setTimeout(() => controller.abort(), 95000)
      try {
        const base = (import.meta.env.VITE_RT_API_URL ?? 'http://127.0.0.1:8000').replace(/\/$/, '')
        let response: Response
        // A superseded solve may still be finishing in Python. Wait without enqueueing extra work.
        for (;;) {
          response = await fetch(`${base}/propagation`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: key, signal: controller.signal })
          if (response.status !== 429) break
          await new Promise<void>((resolve, reject) => {
            const abort = () => { window.clearTimeout(wait); reject(new DOMException('Aborted', 'AbortError')) }
            const wait = window.setTimeout(() => { controller.signal.removeEventListener('abort', abort); resolve() }, 1000)
            controller.signal.addEventListener('abort', abort, { once: true })
            if (controller.signal.aborted) abort()
          })
        }
        const data = await response.json()
        if (!response.ok) throw Error(typeof data.detail === 'string' ? data.detail : `Sionna API returned HTTP ${response.status}.`)
        const result = parseRTResult(data)
        if (!cancelled) setState({ key, status: 'ready', result })
      } catch (error) {
        if (!cancelled) setState({ key, status: 'error', error: error instanceof Error && error.name === 'AbortError' ? 'The solve timed out. Reduce depth or samples and retry.' : error instanceof TypeError ? 'Cannot reach the optional Sionna service at port 8000. Start it using the README instructions, then retry.' : error instanceof Error ? error.message : 'Sionna RT failed.' })
      } finally { window.clearTimeout(timeout) }
    }, 400)
    return () => { cancelled = true; window.clearTimeout(timer); controller.abort() }
  }, [key, mode, retry])
  if (mode === 'illustrative') return { result: illustrative.calculate(config), status: 'ready' as const, error: undefined, refresh: () => setRetry(n => n + 1) }
  const current = state.key === key
  return { result: current && state.status === 'ready' && state.result ? state.result : { backend: 'Sionna RT' as const, paths: [] }, status: current ? state.status : 'loading' as const, error: current ? state.error : undefined, refresh: () => setRetry(n => n + 1) }
}
