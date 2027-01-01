import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { signInForTest } from './session.mjs'
const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage()
page.setDefaultTimeout(48000)
try {
  const base = process.env.BASE_URL || 'http://127.0.0.1:3000'
  await signInForTest(page, base)
  await page.goto(new URL('/#games/import', base).href)
  for (const [provider, name] of [
    ['Chess.com', process.env.CHESSCOM_HANDLE],
    ['Lichess', process.env.LICHESS_HANDLE],
  ]) {
    if (!name) continue
    await page.getByRole('button', { name: provider, exact: true }).click()
    await page.getByLabel('Nome público').fill(name)
    for (let pass = 0; pass < 2; pass++) {
      const response = page.waitForResponse(
        async (r) => r.url().endsWith('/api/sync') && r.request().postDataJSON().action === 'games',
      )
      if (!pass) await page.getByRole('button', { name: 'Conectar e importar' }).click()
      else
        await page
          .locator('.panel')
          .filter({ has: page.getByRole('heading', { name: name + ' · ' + provider }) })
          .getByRole('button', { name: /sincroniza/i })
          .click()
      const r = await response
      if (!r.ok()) throw Error((await r.json()).error)
      await page.getByRole('status').filter({ hasText: /nova/ }).waitFor()
      const rows = (
        await (await page.request.get(new URL('/api/data?collection=games', page.url()).href)).json()
      ).records
      assert.equal(new Set(rows.map((r) => r.id)).size, rows.length)
      const own = rows.filter(
        (r) => r.data.provider === (provider === 'Lichess' ? 'lichess' : 'chesscom'),
      )
      assert.ok(own.length)
      console.log(provider, pass + 1, own.length, 'partidas distintas')
    }
  }
  await page.getByRole('link', { name: 'Histórico' }).click()
  await page.locator('.gameLine').first().waitFor()
  for (const width of [1366, 360]) {
    await page.setViewportSize({ width, height: 820 })
    await page.screenshot({ path: '/tmp/chess-games-' + width + '.png' })
  }
} finally {
  await browser.close()
}
