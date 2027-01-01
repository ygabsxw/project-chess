import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { signInForTest } from './session.mjs'
const browser = await chromium.launch({ channel: 'chrome' })
const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, hasTouch: true })
const p = await ctx.newPage()
await p.addInitScript(() => {
  const play = HTMLMediaElement.prototype.play
  HTMLMediaElement.prototype.play = function (...args) {
    return play.apply(this, args).then(() => {
      if (this.src.startsWith('blob:')) window.offlineSound = { player: this, start: this.currentTime }
    })
  }
})
p.setDefaultTimeout(9000)
const failures = []
p.on('response', (r) => {
  if (r.status() >= 400) failures.push([r.status(), r.url()])
})
p.on('pageerror', (err) => failures.push(err.message))
p.on('console', (m) => {
  if (m.type() === 'error') failures.push([m.location().url, m.text().slice(0, 200)])
})
try {
  const base = process.env.BASE_URL || 'http://127.0.0.1:3100'
  await signInForTest(p, base)
  await p.goto(base)
  await p.getByRole('heading', { name: 'Hoje', exact: true }).waitFor()
  await p.waitForFunction(() => navigator.serviceWorker.controller)
  const manifest = await (await p.request.get(base + '/manifest.webmanifest')).json()
  assert.ok(manifest.icons.some((x) => x.sizes === '512x512'))
  const cached = await p.evaluate(async () =>
    Promise.all(
      (await caches.keys()).map(async (k) =>
        (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname),
      ),
    ),
  )
  assert.ok(cached.flat().length >= 3 && cached.flat().every((path) => path.startsWith('/offline/')))
  assert.ok(cached.flat().includes('/offline/capture.mp3'))
  assert.ok(cached.flat().includes('/offline/move.mp3'))
  assert.ok(cached.flat().includes('/offline/check.mp3'))
  assert.ok(cached.flat().includes('/offline/promotion.mp3'))
  await ctx.setOffline(true)
  await p.getByRole('link', { name: 'Abrir lições offline' }).click()
  await p.getByRole('heading', { name: 'Project Chess · Offline' }).waitFor()
  await ctx.setOffline(false)
  await p.getByRole('button', { name: 'Tentar reconectar' }).click()
  await p.getByRole('heading', { name: 'Hoje', exact: true }).waitFor()
  await ctx.setOffline(true)
  await p.reload()
  await p.getByRole('heading', { name: 'Project Chess · Offline' }).waitFor()
  await p.screenshot({ path: '/tmp/chess-offline.png' })
  for (const sq of ['d5', 'b4']) await p.locator('[data-square="' + sq + '"]').tap()
  await p.getByText('Tente outro lance.').waitFor()
  await p.waitForFunction(() => {
    const playback = window.offlineSound
    return playback && !playback.player.muted && playback.player.currentTime > playback.start
  })
  await p.locator('[data-square="d5"][aria-label*="cavalo" i]').waitFor()
  assert.equal(await p.getByText(/Procure uma casa/).count(), 0)
  for (const sq of ['d5', 'f6']) await p.locator('[data-square="' + sq + '"]').tap()
  await p.getByText('Muito bem!').waitFor()
  await ctx.setOffline(false)
  await p.getByRole('button', { name: 'Tentar reconectar' }).click()
  await p.getByRole('heading', { name: 'Hoje', exact: true }).waitFor()
  assert.deepEqual(failures, [])
  console.log('Manifesto, cache exclusivo das lições, solução offline e reconexão OK')
} finally {
  await browser.close()
}
