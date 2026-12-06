import { test, expect } from '@playwright/test'

test('source room is retained, every object moves, and model evaluation stays explicitly not run', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'TX · Transmitter', exact: true }).waitFor()
  await page.getByRole('button', { name: 'Move to new space', exact: true }).click()
  await expect(page.getByText('Source reference saved · Illustrative propagation')).toBeVisible()
  await expect(page.getByText('Older model: not loaded')).toBeVisible()
  await expect(page.getByRole('table')).toContainText('Propagation comparison — not model accuracy')
  await expect(page.getByRole('button', { name: 'Play animation', exact: true })).toBeVisible()
  await expect(page.locator('.scene-heading')).toContainText('New space')
  const downloadEvent = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export comparison' }).click()
  const download = await downloadEvent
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
  await page.getByRole('button', { name: 'Restore source', exact: true }).click()
  await expect(page.getByLabel('Participant X position')).toHaveValue('2.5')
  await expect(page.locator('.scene-heading')).not.toContainText('New space')
  await page.getByRole('button', { name: 'Reset scene' }).click()
  await expect(page.getByText(/Source reference saved/)).toHaveCount(0)
})
