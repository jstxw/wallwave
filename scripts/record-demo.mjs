#!/usr/bin/env node
// Records the app's scripted sequences (src/demo/) to MP4s, one frame at a time. The browser renders each frame at its
// exact time, so the video is smooth at any frame rate, however slow the machine is. See docs/demo-video.md.
//
// Start the dev server first, e.g.  npx vite --host 127.0.0.1 --port 5173 --strictPort
//
//   node scripts/record-demo.mjs --all --theme both --out videos/        every sequence, light and dark
//   node scripts/record-demo.mjs --demo raise-hand --theme dark --out raise-hand-dark.mp4
//   node scripts/record-demo.mjs --demo csi-strip --stills 1,4.5,7 --out stills/   PNG stills instead of a video
//
// Flags (defaults in brackets):
//   --demo <name[,name…]> [raise-hand]   --all (every sequence, in video order)
//   --theme light|dark|both [light]      --port <n> [5173]     --fps <n> [60]
//   --width <px> [1920]  --height <px> [1080]  --scale <n> [1]: render at this pixel ratio, the video stays width×height
//   --out <file.mp4 | folder>   one video: a file [<tmp>/wallwave-<demo>-<theme>.mp4]; several or stills: a folder [<tmp>]
//   --frames <dir>              a folder to hold the JPEG frames while recording [<tmp>]; they go in a new subfolder that is deleted after
//   --quality <1-100> [92]  --crf <n> [18]  --gpu metal|swiftshader [metal on macOS]  --tag on|off [on]
//   --ffmpeg <path> [/opt/homebrew/bin/ffmpeg, else ffmpeg on PATH]   --headed (show the browser)
import { chromium } from '@playwright/test'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

const args = {}
for (let i = 2; i < process.argv.length; i++) {
  const key = process.argv[i].replace(/^--/, ''), next = process.argv[i + 1]
  if (next === undefined || next.startsWith('--')) args[key] = true
  else { args[key] = next; i++ }
}
const port = Number(args.port ?? 5173)
const themes = args.theme === 'both' ? ['light', 'dark'] : [args.theme === 'dark' ? 'dark' : 'light']
const fps = Number(args.fps ?? 60)
const width = Number(args.width ?? 1920), height = Number(args.height ?? 1080), scale = Number(args.scale ?? 1)
const quality = Number(args.quality ?? 92), crf = Number(args.crf ?? 18)
const gpu = args.gpu ?? (process.platform === 'darwin' ? 'metal' : 'swiftshader')
const stills = typeof args.stills === 'string' ? args.stills.split(',').map(Number).filter(Number.isFinite) : null
const ffmpeg = args.ffmpeg ?? (existsSync('/opt/homebrew/bin/ffmpeg') ? '/opt/homebrew/bin/ffmpeg' : 'ffmpeg')
const launchArgs = gpu === 'metal'
  ? ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu']
  : ['--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']

try { await fetch(`http://127.0.0.1:${port}/`) } catch {
  console.error(`No dev server on port ${port}. Start one: npx vite --host 127.0.0.1 --port ${port} --strictPort`)
  process.exit(1)
}

let framesDir = null
const cleanUp = () => { if (framesDir && existsSync(framesDir)) rmSync(framesDir, { recursive: true, force: true }); framesDir = null }
process.on('SIGINT', () => { cleanUp(); process.exit(130) })

const browser = await chromium.launch({ headless: !args.headed, args: launchArgs })

/** Opens a page with the sequence started in capture mode, ready to step. */
async function open(demo, theme) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale })
  page.on('pageerror', error => console.error('page error:', error.message))
  // Keep the code fixed while recording: answer the dev server's live-reload socket ourselves, so edits made to the
  // project meanwhile neither reload the page nor change it halfway through.
  await page.routeWebSocket(/./, () => {})
  await page.addInitScript(t => localStorage.setItem('wallwave-theme', t), theme)
  await page.goto(`http://127.0.0.1:${port}/?demo=${encodeURIComponent(demo)}&capture=1&intro=off${args.tag === 'off' ? '&tag=off' : ''}${args.speed ? `&speed=${encodeURIComponent(args.speed)}` : ''}`)
  page.on('framenavigated', frame => { if (frame === page.mainFrame()) console.error('The page reloaded while recording; the result may be wrong.') })
  // The app starts the sequence by itself (?demo=…); wait for it and for the Scene's frame-by-frame hook.
  await page.waitForFunction(() => window.__wallwaveDemo?.state.active && window.__wallwaveDemo.state.advance, null, { timeout: 60_000 })
  const duration = await page.evaluate(name => { window.__wallwaveDemo.play(name); return window.__wallwaveDemo.duration(name) }, demo)
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(800) // the panels' fade-out
  /** Render the frame at t seconds: move the sequence, let React and the labels settle, draw, let the glass catch up. */
  const renderAt = t => page.evaluate(async t => {
    const frame = () => new Promise(done => requestAnimationFrame(() => done()))
    const director = window.__wallwaveDemo
    director.seek(t)
    await frame(); await frame()
    director.state.advance(t * 1000)
    await frame()
  }, t)
  const shoot = path => page.screenshot({ path, type: path.endsWith('.png') ? 'png' : 'jpeg', ...(path.endsWith('.png') ? {} : { quality }), animations: 'disabled', caret: 'hide' })
  for (let i = 0; i < 3; i++) await renderAt(0) // warm up shaders and glass
  return { page, duration, renderAt, shoot }
}

async function record(demo, theme, out) {
  const { page, duration, renderAt, shoot } = await open(demo, theme)
  mkdirSync(dirname(out), { recursive: true })
  // A fresh folder of our own (inside --frames if given), so cleaning up never touches anything else.
  const base = typeof args.frames === 'string' ? resolve(args.frames) : tmpdir()
  mkdirSync(base, { recursive: true })
  framesDir = mkdtempSync(join(base, 'wallwave-frames-'))
  const count = Math.round(duration * fps), started = Date.now()
  for (let i = 0; i < count; i++) {
    await renderAt(i / fps)
    await shoot(join(framesDir, `frame-${String(i).padStart(5, '0')}.jpg`))
    if (i % (fps * 3) === fps * 3 - 1) console.log(`  ${demo} (${theme}): frame ${i + 1}/${count}, ${((Date.now() - started) / (i + 1)).toFixed(0)} ms each`)
  }
  await page.close()
  const encoded = spawnSync(ffmpeg, [
    '-y', '-loglevel', 'error', '-framerate', String(fps), '-i', join(framesDir, 'frame-%05d.jpg'),
    // JPEG frames are full-range; convert to standard-range yuv420p, which every player shows the same way.
    '-vf', `${scale !== 1 ? `scale=${width}:${height}:flags=lanczos,` : ''}scale=in_range=pc:out_range=tv,format=yuv420p`,
    '-c:v', 'libx264', '-preset', 'slow', '-crf', String(crf), '-color_range', 'tv', '-movflags', '+faststart', out,
  ], { stdio: 'inherit' })
  const frames = readdirSync(framesDir).length
  cleanUp()
  if (encoded.error || encoded.status !== 0) throw new Error(`ffmpeg failed (${encoded.error?.message ?? `exit ${encoded.status}`})`)
  console.log(`${out}  (${frames} frames, ${duration} s)`)
}

try {
  const probe = await browser.newPage()
  const renderer = await probe.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2'), info = gl?.getExtension('WEBGL_debug_renderer_info')
    return gl ? String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : 'no WebGL'
  })
  await probe.goto(`http://127.0.0.1:${port}/?intro=off&capture=1`)
  await probe.waitForFunction(() => window.__wallwaveDemo, null, { timeout: 60_000 })
  const known = await probe.evaluate(() => [...window.__wallwaveDemo.names])
  await probe.close()
  const demos = args.all ? known : String(args.demo ?? 'raise-hand').split(',')
  for (const demo of demos) if (!known.includes(demo)) throw new Error(`Unknown sequence "${demo}". Known: ${known.join(', ')}`)
  const several = demos.length * themes.length > 1 || stills
  const folder = resolve(typeof args.out === 'string' ? args.out : tmpdir())
  console.log(`${demos.join(', ')} · ${themes.join(' + ')} · ${width}×${height} @ ${fps} fps · ${renderer}`)
  for (const theme of themes) for (const demo of demos) {
    if (stills) {
      const { page, renderAt, shoot } = await open(demo, theme)
      mkdirSync(folder, { recursive: true })
      for (const t of stills) { await renderAt(t); const path = join(folder, `${demo}-${theme}-${t.toFixed(2)}s.png`); await shoot(path); console.log(path) }
      await page.close()
    } else {
      const out = several ? join(folder, `${demo}-${theme}.mp4`) : resolve(typeof args.out === 'string' ? args.out : join(tmpdir(), `wallwave-${demo}-${theme}.mp4`))
      await record(demo, theme, out)
    }
  }
} finally {
  await browser.close().catch(() => {})
  cleanUp()
}
