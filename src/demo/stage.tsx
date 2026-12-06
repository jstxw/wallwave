// The shared 2D stage for explainer beats (kit.ts: stage(kind, t0, t1, settings)). Every element draws itself from its
// own progress p (0..1) and opacity, so it animates with the sequence's clock, live or frame by frame. Coordinates are
// on a 1920×1080 stage that scales to the window. Colours come from the theme tokens (and the dataviz blue for data).
import type { CSSProperties, ReactNode } from 'react'
import { Glass } from 'glisse'
import { glassEnabled } from '../ui/Surface'
import { paint, StripPlot, stripTheme, tagsShown } from './CsiStrip'
import { inputWindow } from './signal'
import type { StageItem } from './store'

type Box = { x: number; y: number; w: number; h: number }
type Pt = [number, number]
const clamp01 = (x: number) => x < 0 ? 0 : x > 1 ? 1 : x
const ease = (x: number) => { const t = clamp01(x); return t * t * (3 - 2 * t) }
/** Share of p through [a, b], eased. */
const part = (p: number, a: number, b: number) => ease((p - a) / (b - a))
const mix = (a: number, b: number, k: number) => a + (b - a) * k

/** A glass card (plain when glass is off). */
export function Card({ className = '', style, children }: { className?: string; style?: CSSProperties; children: ReactNode }) {
  return glassEnabled ? <Glass variant="regular" className={`demo-card ${className}`} style={style}>{children}</Glass>
    : <div className={`demo-card surface-plain ${className}`} style={style}>{children}</div>
}
const rise = (item: StageItem): CSSProperties => ({ opacity: item.opacity, transform: `translateY(${(1 - item.p) * 16}px) scale(${0.96 + 0.04 * item.p})` })
const Svg = ({ item, children }: { item: StageItem; children: ReactNode }) =>
  <svg className="demo-svg" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid meet" style={{ opacity: item.opacity }}>{children}</svg>

// ---------- The model's input window: 500 time steps × 232 subcarriers, computed from the scene ----------

const windows: Partial<Record<'light' | 'dark', string>> = {}
let windowValues: ReturnType<typeof inputWindow> | null = null
function windowImage() {
  const theme = stripTheme()
  if (!windows[theme]) {
    windowValues ??= inputWindow()
    const { steps, subcarriers, values } = windowValues
    windows[theme] = paint((i, k) => values[i * subcarriers + k], steps, subcarriers)
  }
  return windows[theme]!
}

function Matrix(item: StageItem) {
  const b = item.box as Box, id = `reveal-${b.x}-${b.y}`
  return <Svg item={item}>
    <defs><clipPath id={id}><rect x={b.x} y={b.y} width={b.w * item.p} height={b.h}/></clipPath></defs>
    <image href={windowImage()} x={b.x} y={b.y} width={b.w} height={b.h} preserveAspectRatio="none" clipPath={`url(#${id})`} style={{ imageRendering: 'pixelated' }}/>
    <rect className="frame" x={b.x} y={b.y} width={b.w} height={b.h} rx={6}/>
    {item.label
      ? <text className="axis strong" x={b.x + b.w / 2} y={b.y + b.h + 40} textAnchor="middle">{item.label as string}</text>
      : <><text className="axis" x={b.x} y={b.y + b.h + 34}>time · 500 steps</text>
        <text className="axis" transform={`translate(${b.x - 18} ${b.y + b.h}) rotate(-90)`}>subcarriers · 232</text></>}
  </Svg>
}

/** Cut lines: one per time step ('columns'), or a grid of patches. */
function Cuts(item: StageItem) {
  const b = item.box as Box, cols = (item.cols as number) ?? 500, rows = (item.rows as number) ?? 1
  let d = ''
  for (let i = 1; i < cols; i++) if (i / cols <= item.p) { const x = b.x + b.w * i / cols; d += `M${x.toFixed(1)} ${b.y}V${b.y + b.h}` }
  for (let j = 1; j < rows; j++) { const y = b.y + b.h * j / rows; d += `M${b.x} ${y}H${b.x + b.w * item.p}` }
  return <Svg item={item}><path className={rows > 1 ? 'cut patch' : 'cut'} d={d}/></Svg>
}

function Counter(item: StageItem) {
  const value = Math.round(mix(item.from as number, item.to as number, item.p))
  return <Svg item={item}>
    <text className="count" x={item.x as number} y={item.y as number} textAnchor="middle">{value}</text>
    <text className="axis" x={item.x as number} y={(item.y as number) + 40} textAnchor="middle">{item.label as string}</text>
  </Svg>
}

/** Hidden spans: half the time steps, in spans of 25, covered left to right ('mask') or uncovered again ('rebuild').
 *  A mask with `fill: [t0, t1]` uncovers them again over that time, in the same item (no fade between two items). */
const SLOTS = [1, 2, 5, 7, 8, 11, 12, 15, 17, 18] // 10 of the 20 spans of 25 steps
function Spans(item: StageItem) {
  const b = item.box as Box, w = b.w / 20, rebuild = item.kind === 'rebuild', fill = item.fill as [number, number] | undefined
  const u = fill ? clamp01(((item.t as number) - fill[0]) / (fill[1] - fill[0])) : 0
  return <Svg item={item}>{SLOTS.map((s, i) => {
    const k = clamp01(item.p * SLOTS.length - i), o = rebuild ? 1 - k : k * (1 - clamp01(u * SLOTS.length - i))
    return o > 0 && <rect key={s} className="span" x={b.x + s * w + 1} y={b.y + 1} width={w - 2} height={b.h - 2} rx={3} style={{ opacity: o }}/>
  })}</Svg>
}

function Pill(item: StageItem) {
  const x = item.x as number, y = item.y as number, text = item.text as string, w = text.length * 11 + 40
  return <Svg item={item}><g style={{ transform: `translateY(${(1 - item.p) * 10}px)` }}>
    <rect className="badge" x={x - w / 2} y={y - 22} width={w} height={44} rx={22}/>
    <text className="badge-text" x={x} y={y + 7} textAnchor="middle">{text}</text>
  </g></Svg>
}

/** A labelled box that slides in from an offset (`from`), with optional lines of smaller text. */
function Block(item: StageItem) {
  const { x, y, w, h } = item as unknown as Box, [dx, dy] = (item.from as Pt) ?? [0, 24], lines = (item.lines as string[]) ?? []
  const k = 1 - item.p, top = lines.length ? y + 44 : y + h / 2 + 8
  return <Svg item={item}><g style={{ transform: `translate(${dx * k}px, ${dy * k}px)`, opacity: item.p }}>
    <rect className={`block${item.accent ? ' accent' : ''}`} x={x} y={y} width={w} height={h} rx={16}/>
    <text className="block-title" x={x + w / 2} y={top} textAnchor="middle">{item.text as string}</text>
    {lines.map((line, i) => <text key={line} className="axis" x={x + w / 2} y={top + 34 + i * 28} textAnchor="middle">{line}</text>)}
  </g></Svg>
}

function Arrow(item: StageItem) {
  const [a, b] = [item.from as Pt, item.to as Pt], end: Pt = [mix(a[0], b[0], item.p), mix(a[1], b[1], item.p)]
  const angle = Math.atan2(b[1] - a[1], b[0] - a[0]), head = (r: number) => `${end[0] - 14 * Math.cos(angle + r)},${end[1] - 14 * Math.sin(angle + r)}`
  return <Svg item={item}><path className="arrow" d={`M${a[0]} ${a[1]}L${end[0]} ${end[1]}M${head(0.5)}L${end[0]},${end[1]}L${head(-0.5)}`}/></Svg>
}

/** An arrow along axis-aligned points with rounded corners, drawn in as `p` goes 0 → 1, with one head at the end
 *  (head: false for a plain bracket). */
function Loop(item: StageItem) {
  const pts = item.points as Pt[], r = 24
  let d = `M${pts[0][0]} ${pts[0][1]}`
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1], [cx, cy] = pts[i], [nx, ny] = pts[i + 1]
    const a = Math.min(r, Math.hypot(cx - px, cy - py) / 2), b = Math.min(r, Math.hypot(nx - cx, ny - cy) / 2)
    d += `L${cx - Math.sign(cx - px) * a} ${cy - Math.sign(cy - py) * a}Q${cx} ${cy} ${cx + Math.sign(nx - cx) * b} ${cy + Math.sign(ny - cy) * b}`
  }
  const [lx, ly] = pts[pts.length - 1], [qx, qy] = pts[pts.length - 2], angle = Math.atan2(ly - qy, lx - qx)
  const head = (a: number) => `${lx - 14 * Math.cos(angle + a)},${ly - 14 * Math.sin(angle + a)}`
  return <Svg item={item}>
    <path className="arrow" d={`${d}L${lx} ${ly}`} pathLength={1} style={{ strokeDasharray: 1, strokeDashoffset: 1 - item.p }}/>
    {item.p > 0.97 && item.head !== false && <path className="arrow" d={`M${head(0.5)}L${lx},${ly}L${head(-0.5)}`}/>}
  </Svg>
}

/** A row of tokens (squares) appearing left to right; `pool` gathers them into one at `to`. */
function Tokens(item: StageItem) {
  const n = item.n as number, x = item.x as number, y = item.y as number, size = (item.size as number) ?? 30, gap = (item.gap as number) ?? 10
  const to = item.to as Pt | undefined, pooling = item.kind === 'pool'
  return <Svg item={item}>{Array.from({ length: n }, (_, i) => {
    const k = pooling ? 1 : clamp01(item.p * n - i), cx = x + i * (size + gap), g = pooling ? ease(item.p) : 0
    const px = to ? mix(cx, to[0], g) : cx, py = to ? mix(y, to[1], g) : y
    return k > 0 && <rect key={i} className="token" x={px - size / 2} y={py - size / 2} width={size} height={size} rx={6} style={{ opacity: k * (pooling ? 1 - 0.85 * g : 1), transform: `scale(${0.6 + 0.4 * k})`, transformOrigin: `${px}px ${py}px` }}/>
  })}{item.label ? <text className="axis" x={x + (n - 1) * (size + gap) / 2} y={y + size + 22} textAnchor="middle">{item.label as string}</text> : null}</Svg>
}

/** Attention: arcs between tokens of a row, drawn as p grows. */
const PAIRS: Pt[] = [[0, 5], [1, 9], [2, 4], [3, 11], [5, 8], [6, 13], [7, 10], [9, 14], [4, 12], [10, 15], [0, 15], [8, 12]]
function Arcs(item: StageItem) {
  const x = item.x as number, y = item.y as number, step = ((item.size as number) ?? 30) + ((item.gap as number) ?? 10)
  return <Svg item={item}>{PAIRS.map(([a, b], i) => {
    const xa = x + a * step, xb = x + b * step, k = clamp01(item.p * PAIRS.length / 3 - i / 3)
    return <path key={i} className="arc" pathLength={1} d={`M${xa} ${y}Q${(xa + xb) / 2} ${y - Math.abs(xb - xa) * 0.42} ${xb} ${y}`} style={{ strokeDasharray: 1, strokeDashoffset: 1 - k }}/>
  })}</Svg>
}

/** Horizontal bars without numbers (a diagram's output), one highlighted. */
function Bars(item: StageItem) {
  const b = item.box as Box, labels = item.labels as string[], values = item.values as number[], gap = b.h / labels.length
  return <Svg item={item}>{labels.map((label, i) => {
    const k = part(item.p, i * 0.1, 0.5 + i * 0.1), y = b.y + i * gap
    return <g key={label}>
      <text className="axis" x={b.x - 14} y={y + gap / 2 + 6} textAnchor="end">{label}</text>
      <rect className={i === item.highlight ? 'bar' : 'bar quiet'} x={b.x} y={y + gap * 0.2} width={Math.max(4, b.w * values[i] * k)} height={gap * 0.6} rx={4}/>
    </g>
  })}</Svg>
}

/** A meter (no numbers: a concept) filling from `from` to `to`. */
function Meter(item: StageItem) {
  const x = item.x as number, y = item.y as number, w = item.w as number, v = mix(item.from as number, item.to as number, item.p)
  return <Svg item={item}>
    <text className="axis" x={x} y={y - 18}>{item.label as string}</text>
    <rect className="track" x={x} y={y} width={w} height={16} rx={8}/>
    <rect className="bar" x={x} y={y} width={Math.max(16, w * v)} height={16} rx={8}/>
  </Svg>
}

/** Steps joined by a line (a pipeline or a roadmap), revealed one by one. */
function Steps(item: StageItem) {
  const steps = item.steps as string[], x = item.x as number, y = item.y as number, w = item.w as number, gap = w / (steps.length - 1)
  return <Svg item={item}>
    <path className="link" d={`M${x} ${y}H${x + w * item.p}`}/>
    {steps.map((step, i) => {
      const k = clamp01(item.p * (steps.length - 1) * 1.05 - i + 1), cx = x + i * gap
      return k > 0 && <g key={step} style={{ opacity: k }}>
        <circle className="node" cx={cx} cy={y} r={11}/>
        <text className="axis strong" x={cx} y={y + (i % 2 ? -32 : 48)} textAnchor="middle">{step}</text>
      </g>
    })}
  </Svg>
}

/** A slide heading (size 'small': a section label), with optional lines of smaller text under it. */
function Heading(item: StageItem) {
  const x = item.x as number, y = item.y as number, lines = (item.lines as string[]) ?? []
  return <Svg item={item}><g style={{ transform: `translateY(${(1 - item.p) * 12}px)`, opacity: item.p }}>
    <text className={item.size === 'small' ? 'subheading' : 'heading'} x={x} y={y}>{item.text as string}</text>
    {lines.map((line, i) => <text key={line} className="axis" x={x} y={y + 44 + i * 30}>{line}</text>)}
  </g></Svg>
}

/** One run's training budget as a bar over epochs: a chip and label on the left, then segments ('mae': no labels)
 *  that grow one after another; each one's text shows once it has grown. Pass ease: 'linear'. */
type Segment = { to: number; text: string; mae?: boolean }
function Epochs(item: StageItem) {
  const x = item.x as number, y = item.y as number, w = item.w as number, h = (item.h as number) ?? 64, total = item.total as number
  const lx = item.lx as number, segments = item.segments as Segment[], head = part(item.p, 0, 0.12), grow = clamp01((item.p - 0.1) / 0.9)
  const starts = segments.map((_, i) => i === 0 ? 0 : segments[i - 1].to)
  return <Svg item={item}>
    {item.label ? <g style={{ opacity: head }}>
      <rect className={item.chip === 'pre' ? 'rc-pre' : 'rc-scratch'} x={lx} y={y + h / 2 - 10} width={20} height={20} rx={5}/>
      <text className="block-title" x={lx + 34} y={y + h / 2 + 9}>{item.label as string}</text>
    </g> : null}
    {segments.map((seg, i) => {
      const a = starts[i] / total, b = seg.to / total, k = part(grow, a, b), sx = x + w * a, full = w * (b - a)
      return <g key={i}>
        {k > 0 && <rect className={seg.mae ? 'seg mae' : 'seg'} x={sx + 3} y={y} width={Math.max(0, full * k - 6)} height={h} rx={12}/>}
        <text className={seg.mae ? 'seg-text mae' : 'seg-text'} x={sx + full / 2} y={y + h / 2 + 7} textAnchor="middle" style={{ opacity: part(k, 0.75, 1) }}>{seg.text}</text>
      </g>
    })}
  </Svg>
}

/** An axis under bars: a tick and a number every `step` up to `total`, the unit after the last number. With `cells`,
 *  the numbers 1..n sit in the middle of each step instead (after an optional `prefix`, e.g. "Month "). */
function Ticks(item: StageItem) {
  const x = item.x as number, y = item.y as number, w = item.w as number, n = Math.round((item.total as number) / (item.step as number))
  return <Svg item={item}>
    <path className="grid" d={`M${x} ${y}H${x + w}`}/>
    {Array.from({ length: n + 1 }, (_, i) => {
      const tx = x + w * i / n
      const label = item.cells ? (i < n ? `${(item.prefix as string) ?? ''}${i + 1}` : null) : i * (item.step as number)
      return <g key={i}><path className="grid" d={`M${tx} ${y}V${y + 8}`}/>
        {label !== null && <text className="tick strong" x={item.cells ? tx + w / n / 2 : tx} y={y + 34} textAnchor="middle">{label}</text>}</g>
    })}
    {item.unit ? <text className="tick strong" x={x + w + 26} y={y + 34}>{item.unit as string}</text> : null}
  </Svg>
}

/** A row of plain pills, appearing one after another from `x`, centred on `y`. */
function Pills(item: StageItem) {
  const x = item.x as number, y = item.y as number, items = item.items as string[], gap = 14
  const widths = items.map(text => text.length * 10.5 + 44), lefts = widths.map((_, i) => x + widths.slice(0, i).reduce((a, b) => a + b + gap, 0))
  return <Svg item={item}>{items.map((text, i) => {
    const k = clamp01(item.p * items.length - i)
    return k > 0 && <g key={text} style={{ opacity: k, transform: `translateY(${(1 - k) * 10}px)` }}>
      <rect className="pill" x={lefts[i]} y={y - 22} width={widths[i]} height={44} rx={22}/>
      <text className="pill-text" x={lefts[i] + widths[i] / 2} y={y + 7} textAnchor="middle">{text}</text>
    </g>
  })}</Svg>
}


/** One step of the through-wall trial, as a small panel (`step` 1–4): the same room; next door, with the weaker path
 *  through the wall; a check that the same gesture repeats; a new pair of rooms. Drawn in as p goes 0 → 1. */
function Trial(item: StageItem) {
  const x = item.x as number, y = item.y as number, w = item.w as number, h = item.h as number, step = item.step as number
  const show = part(item.p, 0, 0.35), draw = part(item.p, 0.35, 1)
  const L = x + 22, R = x + w - 22, T = y + 72, B = y + h - 22, wallY = (T + B) / 2 - 10
  const radioY = B - 64, tx: Pt = [L + 52, radioY], rx: Pt = [R - 52, radioY]
  const dot = ([cx, cy]: Pt, cls: string, label: string, below = true) => <g key={label}>
    <circle className={`room-dot ${cls}`} cx={cx} cy={cy} r={12}/>
    <text className="tick" x={cx} y={below ? cy + 36 : cy - 22} textAnchor="middle">{label}</text>
  </g>
  const path = (pts: Pt[], weak: boolean) => <path className={weak ? 'trial-path weak' : 'trial-path'} pathLength={weak ? undefined : 1}
    d={`M${pts.map(p => p.join(' ')).join('L')}`} style={{ strokeDasharray: weak ? undefined : 1, strokeDashoffset: weak ? undefined : 1 - draw, opacity: weak ? draw * 0.75 : 1 }}/>
  const twoRooms = (a: string, b: string) => {
    const person: Pt = [(L + R) / 2, T + 70]
    return <>
      <rect className="room" x={L} y={T} width={R - L} height={wallY - T - 6} rx={8}/>
      <rect className="room" x={L} y={wallY + 6} width={R - L} height={B - wallY - 6} rx={8}/>
      <path className="room-wall" d={`M${L - 4} ${wallY}H${R + 4}`}/>
      <text className="tick" x={L + 14} y={T + 26}>{b}</text>
      <text className="tick" x={L + 14} y={wallY + 32}>{a}</text>
      {path([tx, person, rx], true)}
      <text className="tick strong" x={(L + R) / 2} y={radioY + 6} textAnchor="middle" style={{ opacity: draw }}>much weaker</text>
      {dot(tx, 'tx', 'Router')}{dot(rx, 'rx', 'Receiver')}{dot(person, 'person', 'Person', false)}
    </>
  }
  let body: ReactNode
  if (step === 1) {
    const person: Pt = [(L + R) / 2, T + 90]
    body = <>
      <rect className="room" x={L} y={T} width={R - L} height={B - T} rx={8}/>
      <text className="tick" x={L + 14} y={T + 26}>Room A</text>
      {path([tx, person, rx], false)}
      {dot(tx, 'tx', 'Router')}{dot(rx, 'rx', 'Receiver')}{dot(person, 'person', 'Person', false)}
    </>
  } else if (step === 2) body = twoRooms('Room A', 'Room B')
  else if (step === 4) body = twoRooms('Room C', 'Room D')
  else {
    const rows = [0, 1, 2], gap = (B - T - 60) / 3
    body = <>
      {rows.map(i => {
        const cy = T + 30 + gap * (i + 0.5), n = 64
        let d = ''
        for (let k = 0; k <= n; k++) { const u = k / n, env = Math.exp(-((u - 0.5) ** 2) / 0.03); d += `${k ? 'L' : 'M'}${(L + u * (R - L)).toFixed(1)} ${(cy - Math.sin(u * Math.PI * 9) * 26 * env).toFixed(1)}` }
        return <path key={i} className="trial-wave" pathLength={1} d={d} style={{ strokeDasharray: 1, strokeDashoffset: 1 - part(draw, i * 0.2, 0.6 + i * 0.2) }}/>
      })}
      <text className="tick strong" x={(L + R) / 2} y={B - 8} textAnchor="middle" style={{ opacity: draw }}>same gesture, same change?</text>
    </>
  }
  return <Svg item={item}><g style={{ transform: `translateY(${(1 - show) * 14}px)`, opacity: show }}>
    <rect className="block" x={x} y={y} width={w} height={h} rx={16}/>
    <text className="block-title" x={x + 24} y={y + 46}>{item.text as string}</text>
    {body}
  </g></Svg>
}

// ---------- Real results (public/results/benchmark.json) ----------

type Split = { id: string; label: string; accuracy: number; majorityBaseline: number; activities: { id: string; recall: number }[] }
type Run = { splits: Split[]; pretraining?: { windows: number } }
let splits: Split[] | null = null, runs: { scratch: Run; pretrained: Run } | null = null
if (typeof window !== 'undefined') fetch('/results/benchmark.json').then(r => r.json()).then(d => { splits = d.splits; runs = d.runs ?? null }).catch(() => {})

function Results(item: StageItem) {
  const b = item.box as Box
  if (!splits) return null
  const bw = 132, step = b.w / splits.length, y = (v: number) => b.y + b.h * (1 - v)
  const base = splits.reduce((s, x) => s + x.majorityBaseline, 0) / splits.length, sweep = part(item.p, 0.82, 1)
  const bars = splits.map((s, i) => {
    const k = i === 0 ? part(item.p, 0, 0.22) : part(item.p, 0.36 + i * 0.07, 0.6 + i * 0.07)
    return { s, k, cx: b.x + step * (i + 0.5), top: y(s.accuracy * k) }
  })
  return <Svg item={item}>
    <text className="block-title" x={b.x} y={b.y - 44}>Accuracy on 5 activities</text>
    {[0, 0.25, 0.5, 0.75, 1].map(v => <g key={v}><path className="grid" d={`M${b.x} ${y(v)}H${b.x + b.w}`}/><text className="tick" x={b.x - 12} y={y(v) + 5} textAnchor="end">{v * 100}%</text></g>)}
    {bars.map(({ s, cx, top }) => <path key={s.label} className="bar-shape" d={`M${cx - bw / 2} ${y(0)}V${top + 4}Q${cx - bw / 2} ${top} ${cx - bw / 2 + 4} ${top}H${cx + bw / 2 - 4}Q${cx + bw / 2} ${top} ${cx + bw / 2} ${top + 4}V${y(0)}Z`}/>)}
    {sweep > 0 && <g style={{ opacity: Math.min(1, sweep * 2) }}>
      <path className="baseline" d={`M${b.x} ${y(base)}H${b.x + b.w * sweep}`}/>
      <text className="tick strong" x={b.x + b.w + 14} y={y(base) + 5}>Always guessing “walking” ≈ {Math.round(base * 100)}%</text>
    </g>}
    {bars.map(({ s, k, cx, top }) => <g key={s.label}>
      <text className="value" x={cx} y={top - 14} textAnchor="middle" style={{ opacity: k }}>{(s.accuracy * 100 * k).toFixed(1)}%</text>
      <text className="axis strong" x={cx} y={y(0) + 36} textAnchor="middle">{s.label}</text>
    </g>)}
  </Svg>
}

// ---------- Trained on labels only vs pretrained (benchmark.json runs.scratch / runs.pretrained) ----------

const RC = { x: 230, y: 250, w: 1040, h: 460 }, SPLITS = ['test', 'test_cross_user', 'test_cross_env', 'test_cross_device']
const BAR = 92, GAP = 10, rcY = (v: number) => RC.y + RC.h * (1 - v), groupX = (i: number) => RC.x + RC.w / 4 * (i + 0.5)
const accuracy = (run: 'scratch' | 'pretrained', i: number) => runs?.[run].splits.find(s => s.id === SPLITS[i])?.accuracy ?? 0
const pct = (v: number, digits = 1) => `${(v * 100).toFixed(digits)}%`
/** A bar with 4px rounded top corners, standing on the axis. */
const barPath = (cx: number, w: number, v: number) => { const top = rcY(v), l = cx - w / 2, r = cx + w / 2, k = Math.min(4, (rcY(0) - top) / 2); return `M${l} ${rcY(0)}V${top + k}Q${l} ${top} ${l + k} ${top}H${r - k}Q${r} ${top} ${r} ${top + k}V${rcY(0)}Z` }

function RcAxes(item: StageItem) {
  if (!runs) return null
  return <Svg item={item}>{[0, 0.25, 0.5, 0.75, 1].map(v => <g key={v}><path className="grid" d={`M${RC.x} ${rcY(v)}H${RC.x + RC.w}`}/><text className="tick" x={RC.x - 14} y={rcY(v) + 5} textAnchor="end">{v * 100}%</text></g>)}</Svg>
}

/** One bar: 'scratch' (grey, its condition's label below, big value) or 'pretrained' (blue, value and signed change). */
function RcBar(item: StageItem) {
  if (!runs) return null
  const i = item.i as number, run = item.run as 'scratch' | 'pretrained', k = item.p, slide = item.slide as [number, number] | undefined
  const shift = slide ? part(item.t as number, slide[0], slide[1]) : 0, cx = groupX(i) + (run === 'scratch' ? -shift : 1) * (BAR + GAP) / 2
  const v = accuracy(run, i) * k, top = rcY(v), change = (accuracy('pretrained', i) - accuracy('scratch', i)) * 100
  return <Svg item={item}>
    {v > 0 && <path className={run === 'scratch' ? 'rc-scratch' : 'rc-pre'} d={barPath(cx, BAR, v)}/>}
    {run === 'scratch'
      ? <><text className="rc-value big" x={cx} y={top - 16} textAnchor="middle" style={{ opacity: k }}>{pct(v)}</text>
        <text className="axis strong" x={groupX(i)} y={rcY(0) + 38} textAnchor="middle" style={{ opacity: Math.min(1, k * 2) }}>{(item.labels as string[])[i]}</text></>
      : <><text className="rc-change" x={cx} y={top - 46} textAnchor="middle" style={{ opacity: part(k, 0.6, 1) }}>{change >= 0 ? '+' : '−'}{Math.abs(change).toFixed(1)}</text>
        <text className="rc-value" x={cx} y={top - 14} textAnchor="middle" style={{ opacity: k }}>{pct(v)}</text></>}
  </Svg>
}

function RcBaseline(item: StageItem) {
  if (!runs) return null
  const s = runs.scratch.splits, base = s.reduce((a, x) => a + x.majorityBaseline, 0) / s.length, y = rcY(base)
  return <Svg item={item}>
    <path className="baseline" d={`M${RC.x} ${y}H${RC.x + RC.w * item.p}`}/>
    <text className="tick strong" x={RC.x + RC.w + 16} y={y + 6} style={{ opacity: part(item.p, 0.7, 1) }}>Always guessing “walking” ≈ {Math.round(base * 100)}%</text>
  </Svg>
}

function RcLegend(item: StageItem) {
  return <Svg item={item}>
    <rect className="rc-scratch" x={RC.x} y={150} width={18} height={18} rx={4}/><text className="axis strong" x={RC.x + 28} y={166}>Trained on labels only</text>
    <rect className="rc-pre" x={RC.x + 300} y={150} width={18} height={18} rx={4}/><text className="axis strong" x={RC.x + 328} y={166}>Pretrained</text>
  </Svg>
}

/** Seated breathing with new people: the share recognised, before and after pretraining. */
function RcBreathing(item: StageItem) {
  if (!runs) return null
  const recall = (run: 'scratch' | 'pretrained') => runs![run].splits.find(s => s.id === 'test_cross_user')?.activities.find(a => a.id === 'seated-breathing')?.recall ?? 0
  const x = 1430, y = 270, w = 380
  return <Svg item={item}>
    <text className="axis strong" x={x} y={y - 30}>Seated breathing, new people</text>
    {(['scratch', 'pretrained'] as const).map((run, j) => {
      const k = part(item.p, j * 0.45, 0.55 + j * 0.45), v = recall(run) * k, by = y + j * 62
      return <g key={run}>
        <rect className={run === 'scratch' ? 'rc-scratch' : 'rc-pre'} x={x} y={by} width={Math.max(4, w * v)} height={40} rx={4}/>
        <text className="rc-value" x={x + w * v + 14} y={by + 30} style={{ opacity: k }}>{pct(v, 0)}</text>
      </g>
    })}
  </Svg>
}

/** How much was used for pretraining here, against a published study (`study`, from the sequence). */
function RcScale(item: StageItem) {
  if (!runs?.pretrained.pretraining) return null
  const ours = runs.pretrained.pretraining.windows, study = item.study as number, x = RC.x, w = 1580, y = 850
  const kStudy = part(item.p, 0, 0.6), kOurs = part(item.p, 0.45, 0.9)
  return <Svg item={item}>
    <text className="axis strong" x={x} y={y - 14} style={{ opacity: Math.min(1, kStudy * 3) }}>Published study: {item.studyLabel as string}</text>
    <rect className="rc-study" x={x} y={y} width={Math.max(4, w * kStudy)} height={26} rx={4}/>
    <text className="axis strong" x={x} y={y + 76} style={{ opacity: kOurs }}>Our pretraining: ~{(Math.round(ours / 1000)).toLocaleString('en')},000 examples</text>
    <rect className="rc-pre" x={x} y={y + 90} width={Math.max(3, w * ours / study * kOurs)} height={26} rx={3} style={{ opacity: kOurs }}/>
  </Svg>
}

/** Two strips side by side, frozen at the ends of two windows of the sequence. */
function Compare(item: StageItem) {
  const windows = item.windows as { end: number; label: string }[]
  return <Card className="demo-compare" style={rise(item)}>
    <div className="demo-compare-row">
      {windows.map(w => <figure key={w.label}><figcaption>{w.label}</figcaption><StripPlot end={w.end}/></figure>)}
    </div>
    {tagsShown() && <span className="demo-strip-tag">Simulated from the scene</span>}
  </Card>
}

export const stageKinds: Record<string, (item: StageItem) => ReactNode> = {
  compare: Compare, matrix: Matrix, columns: Cuts, patches: Cuts, counter: Counter, mask: Spans, rebuild: Spans,
  badge: Pill, box: Block, arrow: Arrow, loop: Loop, tokens: Tokens, pool: Tokens, arcs: Arcs, bars: Bars, meter: Meter, steps: Steps, results: Results,
  heading: Heading, epochs: Epochs, ticks: Ticks, pills: Pills, trial: Trial,
  'rc-axes': RcAxes, 'rc-bar': RcBar, 'rc-baseline': RcBaseline, 'rc-legend': RcLegend, 'rc-breathing': RcBreathing, 'rc-scale': RcScale,
}

// Draw order: axes, then reference lines, then everything else, so value labels (and their halos) sit on top of the
// "always guessing walking" line instead of being crossed by it.
const LAYER: Record<string, number> = { 'rc-axes': 0, 'rc-baseline': 1 }

export function Stage({ items }: { items: StageItem[] }) {
  const ordered = items.map((item, i) => ({ item, i }))
    .sort((a, b) => (LAYER[a.item.kind] ?? 2) - (LAYER[b.item.kind] ?? 2) || a.i - b.i)
  return <div className="demo-stage">{ordered.map(({ item, i }) => { const Kind = stageKinds[item.kind]; return Kind ? <Kind key={`${item.kind}-${i}`} {...item}/> : null })}</div>
}
