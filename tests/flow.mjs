import {readFileSync} from 'node:fs'
import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome' })
const p = await browser.newPage({ viewport: { width: 1280, height: 880 } })
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
const button = (name) => p.getByRole('button', { name, exact: true })
const visit = async (hash) => {
  await p.evaluate((hash) => {
    location.hash = hash
  }, hash)
}
const shot = async (name) => p.screenshot({ path: '/tmp/chess-' + name + '.png' })
const records = async (collection) =>
  (
    await (await p.request.get(new URL('/api/data?collection=' + collection, p.url()).href)).json()
  ).records.map((r) => r.data)
try {
  await p.goto(process.env.BASE_URL || 'http://127.0.0.1:3000')
  await button('Importar partida').click()
  await button('PGN').click()
  const area = p.locator('textarea')
  await area.fill('1. e4 *')
  await button('Importar PGN').click()
  await p.getByText(/Importe uma partida encerrada/).waitFor()
  assert.equal((await records('games')).length, 0)
  if(process.env.PGN_PATH)await p.getByLabel('Minha cor').selectOption(process.env.SIDE||'b')
  const sample = process.env.PGN_PATH? readFileSync(process.env.PGN_PATH,'utf8'):
    '[Event "Teste sintético"]\n[White "Estudante"]\n[Black "Adversário"]\n[Result "0-1"]\n\n1. f3 e5 2. g4 Qh4# 0-1'
  await area.fill(sample)
  await button('Importar PGN').click()
  await p.getByText(/1 nova/).waitFor()
  await button('Importar PGN').click()
  await p.getByText(/0 nova/).waitFor()
  assert.equal((await records('games')).length, 1)
  await p.getByText(/Revisar contra/).click()
  await button('Fim').click()
  if(!process.env.PGN_PATH)await p.locator('[data-square="h4"][aria-label*="dama" i]').waitFor()
  await p.getByText('Notas e arquivo original').click()
  await p.getByLabel('Anotações').fill('Proteger a diagonal')
  await button('Salvar notas e cor').click()
  await button('Salvo').waitFor()
  await visit('games')
  await button('Favoritar').click()
  await p.locator('[aria-label="Favoritar"][aria-pressed="true"]').waitFor()
  await p.getByLabel('Buscar').fill('sem-jogo-para-essa-busca')
  assert.equal(await p.locator('.gameLine').count(),0)
  await button('Limpar filtros').click()
  await p.locator('.gameLine a').click()
  await p.reload()
  await p.getByText('Notas e arquivo original').click()
  assert.equal(await p.getByLabel('Anotações').inputValue(), 'Proteger a diagonal')
  await p.getByText('Notas e arquivo original').click()
  console.log('PGN ativo bloqueado, idempotência, mate e notas persistentes OK')
  await shot('pgn')
  assert.deepEqual(errors, [])
} catch (e) {
  console.error(errors, (await p.locator('body').innerText()).slice(0, 750))
  throw e
} finally {
  await browser.close()
}
