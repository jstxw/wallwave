import { test, expect, type Page } from '@playwright/test'

// The 3D scene renders in software (SwiftShader) in CI, which can make the first tab click slow.
test.describe.configure({ timeout: 120_000 })

const CONDITIONS = [
  ['Seen conditions', '85.2%'],
  ['New people', '47.4%'],
  ['New rooms', '34.1%'],
  ['New devices', '31.1%'],
] as const

async function openResults(page: Page) {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto('/?intro=off')
  await page.getByRole('radio', { name: 'Results', exact: true }).click()
  // The Results page is lazy-loaded; the dev server compiles it on first request, which is slow under load.
  await expect(page.getByRole('heading', { name: 'Results', level: 1 })).toBeVisible({ timeout: 60_000 })
  return errors
}

test('results page shows the real accuracy, the walking reference and the confusion matrices', async ({ page }) => {
  const errors = await openResults(page)
  await expect(page.getByText('A model trained on Wi-Fi signals to recognise five activities')).toBeVisible()

  // Headline: the four conditions and their accuracies, as visible text and in the chart's accessible name.
  const chart = page.locator('.accuracy-chart')
  for (const [label, value] of CONDITIONS) {
    await expect(chart.getByText(label, { exact: true })).toBeVisible()
    await expect(chart.getByText(value, { exact: true })).toBeVisible()
  }
  const figure = page.getByRole('img', { name: /^Accuracy by test condition/ })
  for (const [label, value] of CONDITIONS) await expect(figure).toHaveAttribute('aria-label', new RegExp(`${label}: ${value.replace('.', '\\.')}`))

  // The "always guessing walking" reference (~51%).
  await expect(chart.getByText('Always guessing “walking” ≈ 51%')).toBeVisible()
  await expect(figure).toHaveAttribute('aria-label', /about 51%/)

  // By activity, training and next step.
  await expect(page.getByText('In new rooms, “Sitting, breathing” is recognised 2% of the time (21 of 860).')).toBeVisible()
  await expect(page.locator('.activity-table tbody tr')).toHaveCount(5)
  await expect(page.getByRole('img', { name: /^Training and validation accuracy over 30 epochs/ })).toBeVisible()
  await expect(page.getByText('the same model, first pretrained on unlabeled Wi-Fi data. Training now.')).toBeVisible()

  // Caveats live in a tooltip.
  const about = page.getByRole('button', { name: 'About these numbers' })
  await about.focus()
  await expect(page.getByRole('tooltip').filter({ hasText: 'One training run (seed 42).' })).toBeVisible()
  await about.blur()

  // Confusion matrices: collapsed at first; the select switches the image.
  const select = page.getByLabel('Confusion matrix', { exact: true })
  await expect(select).toBeHidden()
  await page.getByText('Confusion matrices', { exact: true }).click()
  await expect(select).toBeVisible()
  const image = page.getByRole('img', { name: /^Confusion matrix for/ })
  await expect(image).toHaveAttribute('src', '/results/confusion_matrix_test.png')
  await select.selectOption({ label: 'New rooms' })
  await expect(image).toHaveAttribute('src', '/results/confusion_matrix_test_cross_env.png')
  await expect(image).toHaveAttribute('alt', /new rooms/)
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBeGreaterThan(0)
  await select.selectOption({ label: 'New devices' })
  await expect(image).toHaveAttribute('src', '/results/confusion_matrix_test_cross_device.png')

  expect(errors).toEqual([])
})

test('results page fits a phone screen in both themes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  for (const theme of ['light', 'dark']) {
    await page.addInitScript(t => window.localStorage.setItem('wallwave-theme', t), theme)
    const errors = await openResults(page)
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
    await expect(page.locator('.accuracy-chart').getByText('85.2%', { exact: true })).toBeVisible()
    const overflowing = await page.evaluate(() => Array.from(document.querySelectorAll('.results *'))
      .filter(el => el.getBoundingClientRect().right > window.innerWidth + 0.5 && getComputedStyle(el).visibility !== 'hidden')
      .map(el => el.tagName))
    expect(overflowing).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    expect(errors).toEqual([])
  }
})
