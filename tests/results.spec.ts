import { test, expect, type Page } from '@playwright/test'

// The 3D scene renders in software (SwiftShader) in CI, which can make the first tab click slow.
test.describe.configure({ timeout: 120_000 })

// Accuracy per condition: from scratch, then pretrained (ml/trained_from_scratch.md, ml/pretrained.md).
const CONDITIONS = [
  ['Seen conditions', '85.2%', '84.9%'],
  ['New people', '47.4%', '51.5%'],
  ['New rooms', '34.1%', '32.0%'],
  ['New devices', '31.1%', '32.6%'],
] as const
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

async function openResults(page: Page) {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto('/?intro=off')
  await page.getByRole('radio', { name: 'Results', exact: true }).click()
  // The Results page is lazy-loaded; the dev server compiles it on first request, which is slow under load.
  await expect(page.getByRole('heading', { name: 'Results', level: 1 })).toBeVisible({ timeout: 60_000 })
  return errors
}

test('results page compares both models with the walking reference, training curves and confusion matrices', async ({ page }) => {
  const errors = await openResults(page)
  await expect(page.getByText('A model trained on Wi-Fi signals to recognise five activities')).toBeVisible()

  // Headline: both models' accuracy for the four conditions, as visible text and in the chart's accessible name.
  const chart = page.locator('.accuracy-chart')
  const figure = page.getByRole('img', { name: /^Accuracy by test condition, from scratch → pretrained/ })
  for (const [label, scratch, pretrained] of CONDITIONS) {
    await expect(chart.getByText(label, { exact: true })).toBeVisible()
    await expect(chart.getByText(scratch, { exact: true })).toBeVisible()
    await expect(chart.getByText(pretrained, { exact: true })).toBeVisible()
    await expect(figure).toHaveAttribute('aria-label', new RegExp(escape(`${label}: ${scratch} → ${pretrained}`)))
  }
  await expect(page.locator('.chart-legend').first()).toContainText('From scratch · 30 labeled epochs')
  await expect(page.locator('.chart-legend').first()).toContainText('Pretrained · 10 unlabeled + 20 labeled epochs')

  // The "always guessing walking" reference (~51%) and the takeaway.
  await expect(chart.getByText('Always guessing “walking” ≈ 51%')).toBeVisible()
  await expect(figure).toHaveAttribute('aria-label', /about 51%/)
  await expect(page.getByText('Pretraining made small, mixed changes.')).toBeVisible()

  // Hovering a condition shows macro F1 for both models.
  await chart.locator('.chart-hit').nth(1).hover()
  await expect(chart.locator('.chart-tooltip')).toContainText('Macro F1: 0.30 → 0.33')

  // By activity: from scratch → pretrained per cell.
  const table = page.locator('.activity-table')
  await expect(table.locator('tbody tr')).toHaveCount(5)
  const row = (name: string) => table.getByRole('row').filter({ has: page.getByRole('rowheader', { name, exact: true }) })
  await expect(row('Jumping').getByRole('cell').nth(0)).toContainText('66% → 45%')
  await expect(row('Sitting, breathing').getByRole('cell').nth(2)).toContainText('2% → 9%')
  await expect(row('Waving').getByRole('cell').nth(3)).toContainText('28% → 42%')

  // Training: validation accuracy for both models, and the pretraining error against predicting zeros.
  await expect(page.getByRole('img', { name: 'Validation accuracy after each labeled epoch. From scratch: 30 labeled epochs, best 84.6% at epoch 28. Pretrained: 20 labeled epochs, best 85.4% at epoch 19.' })).toBeVisible()
  const pretraining = page.getByRole('img', { name: /^Error rebuilding hidden parts of held-out signals/ })
  await expect(pretraining).toHaveAttribute('aria-label', /0\.134 at the end\. Predicting zeros scores 0\.489\./)
  await expect(page.getByText('Guessing zeros 0.489')).toBeVisible()
  await expect(page.getByText('more seeds and much more unlabeled Wi-Fi data.')).toBeVisible()

  // Caveats live in tooltips.
  const about = page.getByRole('button', { name: 'About these numbers' })
  await about.focus()
  await expect(page.getByRole('tooltip').filter({ hasText: 'One training run per model (seed 42)' })).toBeVisible()
  await expect(page.getByRole('tooltip').filter({ hasText: 'so it had 10 fewer labeled epochs' })).toBeVisible()
  await about.blur()

  // Confusion matrices: collapsed at first; the model and condition selects switch the image.
  const model = page.getByLabel('Model', { exact: true })
  const condition = page.getByLabel('Condition', { exact: true })
  await expect(condition).toBeHidden()
  await page.getByText('Confusion matrices', { exact: true }).click()
  await expect(model).toBeVisible()
  const image = page.getByRole('img', { name: /^Confusion matrix,/ })
  await expect(image).toHaveAttribute('src', '/results/confusion_matrix_test.png')
  await condition.selectOption({ label: 'New rooms' })
  await expect(image).toHaveAttribute('src', '/results/confusion_matrix_test_cross_env.png')
  await model.selectOption({ label: 'Pretrained' })
  await expect(image).toHaveAttribute('src', '/results/confusion_matrix_pretrained_test_cross_env.png')
  await expect(image).toHaveAttribute('alt', /pretrained model, new rooms/)
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBeGreaterThan(0)
  await condition.selectOption({ label: 'New devices' })
  await expect(image).toHaveAttribute('src', '/results/confusion_matrix_pretrained_test_cross_device.png')

  expect(errors).toEqual([])
})

test('results page fits a phone screen in both themes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  for (const theme of ['light', 'dark']) {
    await page.addInitScript(t => window.localStorage.setItem('wallwave-theme', t), theme)
    const errors = await openResults(page)
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
    await expect(page.locator('.accuracy-chart').getByText('84.9%', { exact: true })).toBeVisible()
    await expect(page.locator('.activity-table')).toBeVisible()
    // Nothing visible may stick out sideways (hidden screen-reader tables are clipped to 1px).
    const overflowing = await page.evaluate(() => Array.from(document.querySelectorAll('.results *'))
      .filter(el => el.getBoundingClientRect().right > window.innerWidth + 0.5 && getComputedStyle(el).visibility !== 'hidden' && !el.closest('.sr-only'))
      .map(el => el.tagName))
    expect(overflowing).toEqual([])
    expect(await page.evaluate(() => {
      const results = document.querySelector('.results')!
      return document.documentElement.scrollWidth <= window.innerWidth && results.scrollWidth <= results.clientWidth
    })).toBe(true)
    expect(errors).toEqual([])
  }
})
