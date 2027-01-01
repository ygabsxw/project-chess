import { chromium } from '@playwright/test'
import { signInForTest } from './session.mjs'
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage()
  page.on('pageerror', (e) => console.error(e.message))
  page.on('response', (r) => {
    if (r.status() >= 400) console.log(r.status(), r.url())
  })
  const base = process.env.BASE_URL || 'http://127.0.0.1:3000'
  await signInForTest(page, base)
  await page.goto(base)
  await page
    .locator('main')
    .getByRole('heading', { name: 'Hoje', exact: true })
    .waitFor({ timeout: 12000 })
    .catch(async (e) => {
      console.log((await page.locator('body').innerText()).slice(0, 400))
      throw e
    })
  for (const width of [1366, 360]) {
    await page.setViewportSize({ width, height: width === 360 ? 800 : 860 })
    for (const path of process.argv.slice(2)) {
      await page.evaluate((path) => (location.hash = path), path)
      await page.waitForTimeout(200)
      await page.evaluate(() => document.fonts.ready)
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth))
        throw Error('Overflow ' + width + ' ' + path)
      await page.screenshot({ path: '/tmp/chess-' + width + '-' + path.replaceAll('/', '-') + '.png' })
    }
  }
} finally {
  await browser.close()
}
