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
  await home()
}
try {
  await page.goto(process.env.BASE_URL || 'http://127.0.0.1:3000')
  await home()
  assert.equal(
    (await (await page.request.get(new URL('/api/auth', page.url()).href)).json()).mode,
    'sqlite',
  )
  const auth = new URL('/api/auth', page.url())
  const owner = (await (await page.request.get(auth.href)).json()).user.id
  const read = await (await page.request.get(new URL('/api/data', page.url()).href)).json()
  assert.equal(read.owner, owner)
  const stale = await page.request.post(auth.href, {
    headers: { Origin: auth.origin },
    data: { action: 'register', owner: randomUUID(), email, password },
  })
  assert.equal(stale.status(), 409)
  await button('Trocar tema').click()
  await page.locator('.shell.dark').waitFor()
  await settings()
  await sign('Cadastrar')
  await page.locator('.shell.dark').waitFor()
  await settings()
  await button('Sair da conta').click()
  await home()
  assert.equal(await page.locator('.shell.dark').count(), 0)
  await settings()
  await button('Entrar').click()
  await sign('Entrar')
  await page.locator('.shell.dark').waitFor()
  await page.screenshot({ animations: 'disabled', path: '/tmp/chess-account-dark.png' })
  await settings()
  await button('Excluir conta e dados').click()
  await page.getByLabel(/Para apagar/).fill('EXCLUIR')
  await page.getByLabel(/Senha do Project Chess/).fill(password)
  await button('Apagar definitivamente').click()
  await home()
  assert.equal(await page.locator('.shell.dark').count(), 0)
  console.log('Visitante, cadastro, saída, isolamento, entrada e exclusão do perfil de teste OK')
} finally {
  await browser.close()
}
