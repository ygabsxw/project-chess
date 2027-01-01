import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
page.setDefaultTimeout(7000)
const button = (name) => page.getByRole('button', { name, exact: true })
const email = 'test-' + randomUUID() + '@example.test'
const password = randomUUID()
const settings = async () => {
  await page.getByRole('link', { name: 'Configurações' }).click()
  await page.getByRole('heading', { name: 'Configurações' }).waitFor()
}
const home = async () => {
  await page.getByRole('heading', { name: 'Hoje', exact: true }).waitFor()
}
const sign = async (name) => {
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel(/Senha do Project Chess/).fill(password)
  await page.locator('form').getByRole('button', { name, exact: true }).click()
}
try {
  await page.goto(new URL('/#games/import', process.env.BASE_URL || 'http://127.0.0.1:3000').href)
  const gate = () => page.getByRole('heading', { name: 'Entre na sua conta' }).waitFor()
  await gate()
  assert.equal(
    (await (await page.request.get(new URL('/api/auth', page.url()).href)).json()).mode,
    'sqlite',
  )
  const auth = new URL('/api/auth', page.url())
  assert.equal((await (await page.request.get(auth.href)).json()).user, null)
  const data = new URL('/api/data', page.url())
  assert.equal((await page.request.get(data.href)).status(), 401)
  const stale = await page.request.post(auth.href, {
    headers: { Origin: auth.origin },
    data: { action: 'register', owner: randomUUID(), email, password },
  })
  assert.equal(stale.status(), 409)
  await button('Criar conta').click()
  await page.getByLabel(/Nome de exibição/).fill('Estudante')
  if (process.env.CHESSCOM_HANDLE) await page.getByLabel('Nome público no Chess.com').fill(process.env.CHESSCOM_HANDLE)
  if (process.env.LICHESS_HANDLE) await page.getByLabel('Nome público no Lichess').fill(process.env.LICHESS_HANDLE)
  await sign('Cadastrar')
  await page.getByRole('heading', { name: 'Meu perfil' }).waitFor()
  await page.getByRole('heading', { name: 'Estudante' }).waitFor()
  for (const handle of [process.env.CHESSCOM_HANDLE, process.env.LICHESS_HANDLE]) {
    if (!handle) continue
    const account = page.locator('.profileAccount').filter({ has: page.getByRole('link', { name: handle, exact: true }) })
    await account.locator('.ratingList dd').first().waitFor({ timeout: 45000 })
    const list = await (await page.request.get(new URL('/api/data?collection=accounts', page.url()).href)).json()
    assert.ok(list.records.some((r) => r.data.handle === handle))
  }
  await page.getByLabel('Nome de exibição').fill('Estudante de xadrez')
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 8
    const context = canvas.getContext('2d')
    context.fillStyle = '#205744'
    context.fillRect(0, 0, 8, 8)
    return canvas.toDataURL().split(',')[1]
  })
  await page.getByLabel('Foto de perfil').setInputFiles({ name: 'fixture.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await button('Salvar perfil').click()
  await page.getByText('Perfil salvo.').waitFor()
  await page.reload()
  await page.getByRole('heading', { name: 'Estudante de xadrez' }).waitFor()
  assert.match(await page.getByRole('link', { name: 'Meu perfil' }).locator('img').getAttribute('src'), /^data:image\/webp;base64,/)
  await page.screenshot({ animations: 'disabled', path: '/tmp/chess-profile-mobile.png' })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await button('Trocar tema').click()
  await page.locator('.shell.dark').waitFor()
  await settings()
  await button('Sair da conta').click()
  await gate()
  assert.equal((await page.request.get(data.href)).status(), 401)
  await sign('Acessar conta')
  await home()
  await page.locator('.shell.dark').waitFor()
  await page.screenshot({ animations: 'disabled', path: '/tmp/chess-account-dark.png' })
  await settings()
  await button('Excluir conta e dados').click()
  await page.getByLabel(/Para apagar/).fill('EXCLUIR')
  await page.getByLabel(/Senha do Project Chess/).fill(password)
  await button('Apagar definitivamente').click()
  await gate()
  assert.equal(await page.locator('.shell.dark').count(), 0)
  console.log('Login obrigatório, cadastro, edição de perfil, saída, reentrada e exclusão OK')
} finally {
  await browser.close()
}
