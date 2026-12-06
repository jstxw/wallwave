import { test, expect } from '@playwright/test'

test('first room is kept, every object moves, and no model is re-tested', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/?intro=off')
  await page.getByRole('button', { name: 'Transmitter', exact: true }).waitFor()
  const fold = page.locator('details.fold > summary', { hasText: 'New room' })
  await fold.click()
  await page.getByRole('button', { name: 'Try a new room', exact: true }).click()
  await expect(page.getByRole('table')).toContainText('First room')
  await expect(page.getByRole('table')).toContainText('First arrival')
  await expect(fold).toContainText('Comparing')
  // The new room is none of the three layouts.
  const layout = page.getByRole('radiogroup', { name: 'Layout' })
  for (const name of ['Same room', 'Through wall', 'Other room']) await expect(layout.getByRole('radio', { name })).toHaveAttribute('aria-checked', 'false')
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
  // The caveat lives in an info tip.
  await page.getByRole('button', { name: 'About the new room' }).hover()
  await expect(page.getByRole('tooltip')).toContainText(/re-test any trained model/)
  const downloadEvent = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export comparison' }).click()
  const download = await downloadEvent
  expect(download.suggestedFilename()).toBe('wallwave-room-transfer.json')
  const { readFile } = await import('node:fs/promises')
  const comparison = JSON.parse(await readFile((await download.path())!, 'utf8'))
  expect(comparison.generalization.status).toBe('not_run')
  expect(comparison.target.scene.preset).toBe('new-space')
  for (const id of ['tx', 'rx', 'person', 'wall']) {
    expect(comparison.target.scene.objects[id].position).not.toEqual(comparison.source.scene.objects[id].position)
  }
  expect(comparison.target.scene.animationTime).toBe(comparison.source.scene.animationTime)
  expect(comparison.source.scene.preset).toBe('through-wall')
  await page.screenshot({ path: 'docs/room-transfer.png', fullPage: true })
  await page.getByRole('button', { name: 'Back to first room', exact: true }).click()
  await expect(layout.getByRole('radio', { name: 'Through wall' })).toHaveAttribute('aria-checked', 'true')
  await expect(fold).not.toContainText('Comparing')
  await page.locator('details.fold > summary', { hasText: 'Objects' }).click()
  await expect(page.getByLabel('Person X position')).toHaveValue('2.5')
  await page.getByRole('button', { name: 'Reset', exact: true }).click()
  await expect(page.getByRole('table')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Back to first room' })).toHaveCount(0)
})
