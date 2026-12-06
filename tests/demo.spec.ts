import { PerspectiveCamera, Vector3 } from 'three'
import { test, expect, type Page } from '@playwright/test'

/** Opens one of the panel's folding rows ("Objects", "New room", "Signal model") if it is closed. */
async function openFold(page: Page, title: string) {
  const summary = page.locator('details.fold > summary', { hasText: title })
  if (!await summary.evaluate(el => (el.parentElement as HTMLDetailsElement).open)) await summary.click()
}

test('interactive scene and all controls', async ({ page }) => {
  test.setTimeout(240_000) // Many steps; slow under software WebGL (SwiftShader).
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto('/?intro=off')
  // The 3D scene loads in its own chunk and compiles its shaders first (slow under SwiftShader).
  await page.getByRole('button', { name: 'Transmitter', exact: true }).waitFor()
  await expect(page.locator('canvas[data-glisse-backdrop]')).toBeVisible()
  await expect(page.locator('.path-stat.reflected')).toContainText('through 2 walls')
  const time = page.getByTestId('play-time')
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  const paused = await time.textContent()
  await page.waitForTimeout(350)
  await expect(time).toHaveText(paused!)
  for (const gesture of ['clap', 'sweep', 'push-pull', 'circle']) {
    await page.getByLabel('Gesture').selectOption(gesture)
    await expect(time).toHaveText('0.0 s')
    const initial = await page.locator('.reflected .path-values strong').textContent()
    await page.getByRole('button', { name: 'Play', exact: true }).click()
    await expect.poll(() => page.locator('.reflected .path-values strong').textContent()).not.toBe(initial)
    await page.getByRole('button', { name: 'Pause', exact: true }).click()
  }
  await page.getByRole('button', { name: 'Restart', exact: true }).click()
  await expect(time).toHaveText('0.0 s')

  const layout = page.getByRole('radiogroup', { name: 'Layout' })
  await layout.getByRole('radio', { name: 'Same room' }).click()
  await expect(layout.getByRole('radio', { name: 'Same room' })).toHaveAttribute('aria-checked', 'true')
  await expect(page.locator('.reflected')).toContainText('clear')
  await layout.getByRole('radio', { name: 'Through wall' }).click()
  await expect(page.locator('.reflected')).toContainText('through 2 walls')

  // Objects is folded away until opened (or until something is picked in the room).
  await expect(page.getByLabel('Person X position')).toBeHidden()
  await openFold(page, 'Objects')
  const initial = await page.locator('.reflected .path-values strong').textContent()
  await page.getByLabel('Person X position').fill('4')
  await expect(page.locator('.reflected .path-values strong')).not.toHaveText(initial!)
  await page.getByLabel('Rotation').fill('45')
  for (const name of ['Transmitter', 'Receiver', 'Wall']) {
    await page.getByRole('button', { name: `Select ${name}`, exact: true }).click()
    await expect(page.getByRole('button', { name: `Select ${name}`, exact: true })).toHaveAttribute('aria-pressed', 'true')
    const input = page.getByLabel(`${name} X position`)
    await input.fill(name === 'Wall' ? '9' : '-4')
    await expect(input).toHaveValue(name === 'Wall' ? '9' : '-4')
  }
  await expect(page.locator('.reflected')).toContainText('clear')
  await layout.getByRole('radio', { name: 'Other room' }).click()
  await expect(page.getByLabel('Wall X position')).toHaveValue('1')
  await expect(page.getByLabel('Rotation')).toHaveValue('43')
  const showWall = page.getByRole('switch', { name: 'Show wall' })
  await showWall.click()
  await expect(showWall).toHaveAttribute('aria-checked', 'false')
  await expect(page.getByRole('button', { name: 'Wall', exact: true })).toHaveCount(0)
  await expect(page.locator('.reflected')).toContainText('through 2 walls')
  await showWall.click()
  await expect(showWall).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByRole('button', { name: 'Wall', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Select Person', exact: true }).click()
  await page.getByRole('button', { name: 'Toggle move gizmo' }).click()
  await expect(page.getByRole('button', { name: 'Toggle move gizmo' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Toggle move gizmo' }).click()

  const viewport = page.locator('canvas[data-glisse-backdrop]')
  const bounds = await viewport.boundingBox()
  if (!bounds) throw Error('Missing scene bounds')
  // "Reset view" only shows once the camera has moved away from its default framing.
  const resetView = page.getByRole('button', { name: 'Reset camera', exact: true })
  await expect(resetView).toBeHidden()
  await page.mouse.move(bounds.x + bounds.width * 0.4, bounds.y + bounds.height / 2)
  await page.mouse.down(); await page.mouse.move(bounds.x + bounds.width * 0.4 + 90, bounds.y + bounds.height / 2 + 20, { steps: 8 }); await page.mouse.up()
  await page.mouse.wheel(0, 100)
  await page.mouse.down({ button: 'right' }); await page.mouse.move(bounds.x + bounds.width * 0.4 + 30, bounds.y + bounds.height / 2 + 10, { steps: 5 }); await page.mouse.up({ button: 'right' })
  await expect(resetView).toBeVisible()
  await resetView.click()
  await expect(resetView).toBeHidden()

  const downloadEvent = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const download = await downloadEvent
  expect(download.suggestedFilename()).toBe('wallwave-scene.json')
  const { readFile } = await import('node:fs/promises')
  const exported = JSON.parse(await readFile((await download.path())!, 'utf8'))
  expect(exported.preset).toBe('changed-room')
  expect(exported.objects.wall.rotation[1]).toBe(0.75)

  // Fine print lives in info tips.
  await openFold(page, 'Signal model')
  await page.getByRole('button', { name: 'About the models' }).hover()
  await expect(page.getByRole('tooltip')).toContainText('not measured data')
  await page.getByRole('button', { name: 'About the paths' }).hover()
  await expect(page.getByRole('tooltip')).toContainText('bigger and slower than real Wi-Fi')

  // The other view and back (its content is covered by results.spec.ts).
  const view = page.getByRole('radiogroup', { name: 'View' })
  await view.getByRole('radio', { name: 'Results' }).click()
  await expect(view.getByRole('radio', { name: 'Results' })).toHaveAttribute('aria-checked', 'true')
  await expect(page.locator('.results-main')).toBeVisible()
  await view.getByRole('radio', { name: 'Scene' }).click()

  await page.getByRole('button', { name: 'Reset', exact: true }).click()
  await openFold(page, 'Objects')
  await expect(page.getByLabel('Person X position')).toHaveValue('2.5')
  await expect(page.getByLabel('Gesture')).toHaveValue('clap')
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Transmitter', exact: true })).toBeVisible()

  // Light and dark: the icon sets and rises (clicks wait for it), and the theme flips halfway.
  const settled = () => page.waitForFunction(() => !document.querySelector('.theme-icon')?.getAnimations({ subtree: true }).length)
  await page.getByRole('button', { name: 'Switch to dark mode' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await settled()
  await page.getByRole('button', { name: 'Switch to light mode' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await settled()

  await page.waitForTimeout(300) // Allow the newly mounted WebGL canvas to present a frame.
  await page.screenshot({ path: 'docs/demo-desktop.png', fullPage: true })
  expect(errors).toEqual([])
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
  // Glass re-measures itself after the resize (slowly under SwiftShader), so allow it to settle.
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), { timeout: 15_000 }).toBe(true)
  await page.waitForTimeout(300) // Camera refits after viewport resize.
  await page.screenshot({ path: 'docs/demo-mobile.png', fullPage: true })
})

test('dragging a 3D translation handle changes shared position and signal paths', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/?intro=off')
  await page.getByRole('button', { name: 'Transmitter', exact: true }).waitFor()
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await openFold(page, 'Objects')
  await page.getByRole('button', { name: 'Toggle move gizmo' }).click()
  await page.waitForTimeout(1500) // Let the gizmo render before hit-testing it (frames are slow under SwiftShader).
  const before = await page.locator('.reflected .path-values strong').textContent()
  // Canvas gizmos have no DOM locator. Project a point on the X handle using the documented camera.
  const bounds = (await page.locator('canvas[data-glisse-backdrop]').boundingBox())!
  const camera = new PerspectiveCamera(42, bounds.width / bounds.height, 0.1, 1000)
  camera.position.set(10, 8.5, 12).multiplyScalar(Math.max(1, 1.2 / camera.aspect))
  camera.lookAt(-0.2, 0.6, 0); camera.updateMatrixWorld()
  const handle = new Vector3(3.4, 0, 0.5).project(camera)
  const x = bounds.x + (handle.x + 1) * bounds.width / 2
  const y = bounds.y + (1 - handle.y) * bounds.height / 2
  await page.mouse.move(x, y)
  await page.waitForTimeout(300)
  await page.mouse.down()
  await page.mouse.move(x + 62, y + 24, { steps: 12 })
  await page.mouse.up()
  await expect(page.getByLabel('Person X position')).not.toHaveValue('2.5')
  await expect(page.locator('.reflected .path-values strong')).not.toHaveText(before!)
})
