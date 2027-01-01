import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

export async function signInForTest(page, base) {
  const url = new URL('/api/auth', base)
  const state = await (await page.request.get(url.href)).json()
  const local = state.mode === 'sqlite'
  const email = local ? randomUUID() + '@example.test' : process.env.CHESS_TEST_EMAIL
  const password = local ? randomUUID() : process.env.CHESS_TEST_PASSWORD
  assert.ok(email && password, 'Use uma conta de teste dedicada na instalação hospedada.')
  const response = await page.request.post(url.href, {
    headers: { Origin: url.origin },
    data: { action: local ? 'register' : 'login', email, password },
  })
  assert.equal(response.status(), 200)
}
