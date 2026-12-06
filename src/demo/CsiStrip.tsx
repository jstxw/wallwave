// The signal strip: strength on 64 subcarriers (rows) over the last 4 seconds (columns), scrolling left. Computed
// from the scene at each moment (signal.ts), never made up, so a still person gives flat bands and a gesture ripples
// them. Colour: one-hue sequential blue (dataviz ramp), light → dark on light screens and dark → light on dark ones.
import { useEffect, useRef } from 'react'
import { Glass } from 'glisse'
import { glassEnabled } from '../ui/Surface'
import { channel, endpoints, signalPaths, SUBCARRIERS } from './signal'
import { demoState, onDemoFrame, type DemoFrame } from './store'
import './demo.css'

/** Columns per second, and how many the strip shows (4 s). */
export const RATE = 30, COLUMNS = 120
/** dB (relative to the direct path) mapped to the bottom and top of the colour scale. */
const LOW = -18, HIGH = 6
const RAMPS = {
  light: ['#f4f8fd', '#cce3fd', '#84b9f3', '#338ced', '#1b64be', '#0e3d7e'],
  dark: ['#141b26', '#0e3d7e', '#1b64be', '#338ced', '#84b9f3', '#cce3fd'],
}
const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
const LUT = Object.fromEntries(Object.entries(RAMPS).map(([name, stops]) => {
  const c = stops.map(rgb), lut = new Uint8ClampedArray(256 * 3)
  for (let i = 0; i < 256; i++) {
    const x = i / 255 * (c.length - 1), j = Math.min(c.length - 2, Math.floor(x)), k = x - j
    for (let ch = 0; ch < 3; ch++) lut[i * 3 + ch] = c[j][ch] + (c[j + 1][ch] - c[j][ch]) * k
  }
  return [name, lut]
})) as Record<'light' | 'dark', Uint8ClampedArray>
export const stripTheme = () => typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'

/** One column (all subcarriers, in dB) at time t of a sequence; cached, since the same t always gives the same frame. */
const caches = new WeakMap<object, Map<number, Float32Array>>()
function columnAt(sample: (t: number) => DemoFrame, index: number) {
  let cache = caches.get(sample)
  if (!cache) caches.set(sample, cache = new Map())
  let column = cache.get(index)
  if (!column) {
    const f = sample(Math.max(0, index / RATE)), objects = f.layout?.objects ?? demoState.scene?.config.objects
    const pose = f.pose ?? { gesture: 'raise-hand' as const, time: 0 }
    column = new Float32Array(SUBCARRIERS)
    if (objects) { const e = endpoints(objects, pose.gesture, pose.time); channel(signalPaths(objects, e.tx, e.rx, e.hand), column) }
    cache.set(index, column)
  }
  return column
}

/** Draws the COLUMNS (+1) columns ending at time `end`; returns how far (in columns) to shift it left for smooth scrolling. */
export function drawStrip(canvas: HTMLCanvasElement, end: number, sample = demoState.sample) {
  const ctx = canvas.getContext('2d')
  if (!ctx || !sample) return 0
  const cols = canvas.width, rows = canvas.height, lut = LUT[stripTheme()], last = Math.floor(end * RATE)
  const image = ctx.createImageData(cols, rows)
  for (let i = 0; i < cols; i++) {
    const column = columnAt(sample, last - cols + 1 + i)
    for (let k = 0; k < rows; k++) {
      const v = Math.round(Math.min(1, Math.max(0, (column[k] - LOW) / (HIGH - LOW))) * 255) * 3, o = ((rows - 1 - k) * cols + i) * 4
      image.data[o] = lut[v]; image.data[o + 1] = lut[v + 1]; image.data[o + 2] = lut[v + 2]; image.data[o + 3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)
  return end * RATE - last
}

/** An image (data URL) of `cols` × `rows` values in dB (value(col, row), row 0 at the bottom), on the strip's colour scale. */
export function paint(value: (col: number, row: number) => number, cols: number, rows: number) {
  const canvas = document.createElement('canvas'), lut = LUT[stripTheme()]
  canvas.width = cols; canvas.height = rows
  const ctx = canvas.getContext('2d')!, image = ctx.createImageData(cols, rows)
  for (let i = 0; i < cols; i++) for (let k = 0; k < rows; k++) {
    const v = Math.round(Math.min(1, Math.max(0, (value(i, k) - LOW) / (HIGH - LOW))) * 255) * 3, o = ((rows - 1 - k) * cols + i) * 4
    image.data[o] = lut[v]; image.data[o + 1] = lut[v + 1]; image.data[o + 2] = lut[v + 2]; image.data[o + 3] = 255
  }
  ctx.putImageData(image, 0, 0)
  return canvas.toDataURL()
}

export const tagsShown = () => typeof window === 'undefined' || new URLSearchParams(window.location.search).get('tag') !== 'off'

/** The strip's plot with its axis words; `end` fixes the window (a still), otherwise it follows the sequence. */
export function StripPlot({ end }: { end?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const draw = () => {
      const c = canvas.current
      if (!c) return
      const shift = drawStrip(c, end ?? demoState.time)
      c.style.transform = `translateX(${(-shift / (COLUMNS + 1)) * 100}%)`
    }
    draw()
    return end === undefined ? onDemoFrame(draw) : undefined
  }, [end])
  return <div className="demo-strip-body">
    <span className="demo-strip-y">subcarriers</span>
    <div className="demo-strip-plot"><canvas ref={canvas} width={COLUMNS + 1} height={SUBCARRIERS}/></div>
    <span className="demo-strip-x">time</span>
  </div>
}

/** The strip card beside an object (rendered by DemoScene3D); unfolds with demoState.strip.open. */
export default function CsiStrip() {
  const card = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const open = () => card.current?.style.setProperty('--open', String(demoState.strip?.open ?? 0))
    open()
    return onDemoFrame(open)
  }, [])
  const content = <>
    <StripPlot/>
    {tagsShown() && <span className="demo-strip-tag">Simulated from the scene</span>}
  </>
  return glassEnabled
    ? <Glass ref={card} variant="regular" className="demo-strip">{content}</Glass>
    : <div ref={card} className="demo-strip surface-plain">{content}</div>
}
