// Shared pieces for the two DOM ripples (the opening ripple and the wave hitting the panel):
// a radial displacement map drawn once on a canvas, and SVG filters that place it with feImage.

const NS = 'http://www.w3.org/2000/svg'

/**
 * A square displacement map: neutral grey (no displacement) except a soft ring that pushes pixels
 * radially in and out. `ring` is the ring's radius and `width` its half-width, both relative to the
 * map's half-size; `periods` is how many in/out swings fit across the ring.
 */
export function ringMap({ size, ring, width, periods }: { size: number; ring: number; width: number; periods: number }) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const profile = (t: number) => Math.sin(periods * Math.PI * t) * Math.cos(Math.PI * t / 2) ** 2
  let peak = 0
  for (let t = -1; t <= 1; t += 0.01) peak = Math.max(peak, Math.abs(profile(t)))
  const image = ctx.createImageData(size, size), half = size / 2
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (x + 0.5 - half) / half, dy = (y + 0.5 - half) / half, u = Math.hypot(dx, dy) || 1e-6
    const t = (u - ring) / width
    const d = Math.abs(t) < 1 ? profile(t) / peak : 0
    const i = (y * size + x) * 4
    image.data[i] = 128 + 127 * d * dx / u
    image.data[i + 1] = 128 + 127 * d * dy / u
    image.data[i + 2] = 128
    image.data[i + 3] = 255
  }
  ctx.putImageData(image, 0, 0)
  return canvas.toDataURL()
}

function svgNode(name: string, attributes: Record<string, string>) {
  const node = document.createElementNS(NS, name)
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value)
  return node
}

export interface RippleSlot {
  /** Use as `filter: url(#id)`. */
  id: string
  /** Centre the map at (x, y) in the filtered element's own pixels, with the given half-size. */
  place(x: number, y: number, half: number): void
  /** Peak-to-peak displacement in px. */
  scale(value: number): void
}

/** Hidden <svg> with `count` displacement filters that all use the map at `href`. Call `remove()` when done. */
export function rippleFilters(prefix: string, count: number, href: string) {
  const svg = svgNode('svg', { width: '0', height: '0', 'aria-hidden': 'true', focusable: 'false' })
  svg.style.position = 'absolute'
  svg.style.pointerEvents = 'none'
  const slots: RippleSlot[] = Array.from({ length: count }, (_, i) => {
    const id = `${prefix}-${i}`
    const filter = svgNode('filter', {
      id, x: '-4%', y: '-4%', width: '108%', height: '108%', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB',
    })
    const image = svgNode('feImage', { href, preserveAspectRatio: 'none', result: 'ring' })
    const map = svgNode('feDisplacementMap', { in: 'SourceGraphic', in2: 'map', xChannelSelector: 'R', yChannelSelector: 'G', scale: '0' })
    filter.append(
      svgNode('feFlood', { 'flood-color': 'rgb(128,128,128)', result: 'flat' }),
      image,
      svgNode('feComposite', { in: 'ring', in2: 'flat', operator: 'over', result: 'map' }),
      map,
    )
    svg.append(filter)
    return {
      id,
      place(x, y, half) {
        image.setAttribute('x', (x - half).toFixed(1))
        image.setAttribute('y', (y - half).toFixed(1))
        image.setAttribute('width', (2 * half).toFixed(1))
        image.setAttribute('height', (2 * half).toFixed(1))
      },
      scale(value) { map.setAttribute('scale', value.toFixed(2)) },
    }
  })
  document.body.append(svg)
  return { slots, remove: () => svg.remove() }
}
