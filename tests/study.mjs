import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { signInForTest } from './session.mjs'
const browser = await chromium.launch({ channel: 'chrome' })
const p = await browser.newPage({ viewport: { width: 390, height: 840 }, hasTouch: true })
p.setDefaultTimeout(7000)
const button = (name) => p.getByRole('button', { name, exact: true })
const visit = (hash) =>
  p.evaluate((hash) => {
    location.hash = hash
  }, hash)
const move = async (uci) => {
  for (const sq of [uci.slice(0, 2), uci.slice(2, 4)])
    await p.locator('[data-square="' + sq + '"]').tap()
}
try {
  const base = process.env.BASE_URL || 'http://127.0.0.1:3000'
  await signInForTest(p, base)
  await p.goto(base)
  await p.getByRole('heading', { name: 'Hoje' }).waitFor()
  await visit('review/example/6')
  await p.locator('.moves button').nth(5).tap()
  const board = await p.locator('.boardFrame').boundingBox()
  assert.ok(board && board.y >= 0 && board.y + board.height < 760)
  await p.getByText('Salvar posição da partida como estudo').click()
  await p.getByLabel('Título').fill('Ataque duplo em f7')
  await move('h5f7')
  await button('Salvar estudo').click()
  await p.getByText('Ataque duplo em f7').click()
  await p.getByText('Editar estudo').waitFor()
  await p.screenshot({ path: '/tmp/chess-study.png' })
  await p.getByText('Treinar linha salva').click()
  await move('h5f7')
  await p.getByText('Muito bem!').waitFor()
  await button('Concluir treino').click()
  await p.getByLabel('Tempo disponível').selectOption('5')
  await p.getByRole('button', { name: /Começar sessão/ }).click()
  await button('Ver solução').click()
  await button('Continuar').waitFor()
  await p.reload()
  await button('Continuar').click()
  await button('Pular').waitFor()
  for (let i = 0; i < 3; i++) {
    if ((await button('Pular').count()) === 0) break
    await button('Pular').click()
    await p.waitForTimeout(180)
  }
  await p.getByLabel('O que você vai observar').fill('Verificar f7')
  await button('Salvar reflexão').click()
  await p.getByRole('heading', { name: 'Hoje' }).waitFor()
  await visit('learn')
  await p.getByText('Verificar f7').waitFor()
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  console.log('Estudo, cartão, sessão, recarga, repetição e diário OK')
} catch (e) {
  console.log((await p.locator('body').innerText()).slice(0, 900))
  throw e
} finally {
  await browser.close()
}
