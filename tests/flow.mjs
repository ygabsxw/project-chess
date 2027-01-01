import { readFileSync } from 'node:fs'
import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { signInForTest } from './session.mjs'
const browser = await chromium.launch({ channel: 'chrome' })
const p = await browser.newPage({ viewport: { width: 1280, height: 880 } })
await p.addInitScript(() => {
  localStorage.setItem('project-chess-move-sound', 'off')
  window.replaySounds = 0
  window.nativeReplayAudio = undefined
  window.forceAudioFallback = false
  const play = HTMLMediaElement.prototype.play
  HTMLMediaElement.prototype.play = function (...args) {
    if (window.forceAudioFallback && this.src.startsWith('blob:')) {
      return Promise.reject(new DOMException('Simulated native media error', 'NotSupportedError'))
    }
    return play.apply(this, args).then(() => {
      if (this.src.startsWith('blob:')) {
        window.replaySounds++
        window.nativeReplayAudio = { player: this, start: this.currentTime }
      }
    })
  }
  const start = AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start = function (...args) {
    window.replaySounds++
    return start.apply(this, args)
  }
})
const errors = []
p.setDefaultTimeout(7000)
p.on('response', async (r) => {
  if (r.status() >= 400) console.log(r.url(), r.status(), (await r.json().catch(() => ({}))).error)
})
p.on('pageerror', (e) => errors.push(e.message))
const button = (name) => p.getByRole('button', { name, exact: true })
const visit = async (hash) => {
  await p.evaluate((hash) => {
    location.hash = hash
  }, hash)
}
const move = async (uci) => {
  for (const sq of [uci.slice(0, 2), uci.slice(2, 4)])
    await p.locator('[data-square="' + sq + '"]').click()
}
const shot = async (name) => p.screenshot({ path: '/tmp/chess-' + name + '.png' })
const records = async (collection) =>
  (
    await (await p.request.get(new URL('/api/data?collection=' + collection, p.url()).href)).json()
  ).records.map((r) => r.data)
try {
  const base = process.env.BASE_URL || 'http://127.0.0.1:3000'
  await signInForTest(p, base)
  await p.goto(base)
  await button('Importar partida').click()
  await button('PGN').click()
  const area = p.locator('textarea')
  await area.fill('1. e4 *')
  await button('Importar PGN').click()
  await p.getByText(/Importe uma partida encerrada/).waitFor()
  assert.equal((await records('games')).length, 0)
  if (process.env.PGN_PATH) await p.getByLabel('Minha cor').selectOption(process.env.SIDE || 'b')
  const sample = process.env.PGN_PATH
    ? readFileSync(process.env.PGN_PATH, 'utf8')
    : '[Event "Teste sintético"]\n[White "Estudante"]\n[Black "Adversário"]\n[Result "0-1"]\n\n1. f3 e5 2. g4 Qh4# 0-1'
  await area.fill(sample)
  await button('Importar PGN').click()
  await p.getByText(/1 nova/).waitFor()
  await button('Importar PGN').click()
  await p.getByText(/0 nova/).waitFor()
  assert.equal((await records('games')).length, 1)
  await p.getByText(/Revisar contra/).click()
  await button('Ver melhor lance').click()
  await p.locator('.reviewSuggestionText b').waitFor({ timeout: 10000 })
  assert.equal((await records('runs')).length, 0)
  await button('Ocultar melhor lance').click()
  await button('Fim').click()
  if (!process.env.PGN_PATH) await p.locator('[data-square="h4"][aria-label*="dama" i]').waitFor()
  await p.getByText('Notas e arquivo original').click()
  await p.getByLabel('Anotações').fill('Proteger a diagonal')
  await button('Salvar notas e cor').click()
  await button('Salvo').waitFor()
  await visit('games')
  await button('Favoritar').click()
  await p.locator('[aria-label="Favoritar"][aria-pressed="true"]').waitFor()
  await p.getByLabel('Buscar').fill('sem-jogo-para-essa-busca')
  assert.equal(await p.locator('.gameLine').count(), 0)
  await button('Limpar filtros').click()
  await p.locator('.gameLine a').click()
  await p.reload()
  await p.getByText('Notas e arquivo original').click()
  assert.equal(await p.getByLabel('Anotações').inputValue(), 'Proteger a diagonal')
  await p.getByText('Notas e arquivo original').click()
  console.log('PGN ativo bloqueado, idempotência, mate e notas persistentes OK')
  const started = Date.now()
  await button('Analisar com Stockfish').click()
  await p.locator('progress').waitFor({ timeout: 6000 })
  await p.waitForFunction(() => document.querySelector('progress')?.value >= 1, null, { timeout: 8000 })
  await button('Pausar análise').click()
  await button('Retomar análise').waitFor()
  await p.reload()
  await button('Retomar análise').click()
  await p.getByText('Momentos da sua partida').waitFor({ timeout: 22000 })
  const runs = await records('runs')
  assert.equal(runs.length, 1)
  assert.equal(runs[0].status, 'completed')
  const items = (await records('positions')).flatMap((c) => c.items)
  const game = (await records('games'))[0]
  assert.equal(items.length, game.moves.length)
  console.log(
    'Stockfish',
    Date.now() - started,
    'ms incluindo pausa e retomada',
    items.length,
    'decisões',
    items.filter((d) => d.reliable).length,
    'comparáveis',
    items
      .filter((d) => d.side === game.color && d.loss > 0.15)
      .map((d) => [d.ply, d.category, d.loss.toFixed(2), d.best.pv[0], d.reliable]),
  )
  await shot('analysis')
  await button('Próximo').click()
  await p.waitForFunction(() => window.replaySounds === 1)
  await p.waitForFunction(() => {
    const playback = window.nativeReplayAudio
    return playback && !playback.player.muted && playback.player.currentTime > playback.start
  })
  await p.evaluate(() => { window.forceAudioFallback = true })
  await p.keyboard.press('ArrowRight')
  await p.waitForFunction(() => window.replaySounds === 2)
  await p.evaluate(() => { window.forceAudioFallback = false })
  const endSoundCount = game.moves.length > 2 ? 3 : 2
  if (game.moves.length > 2) {
    await button('Fim').click()
    await p.waitForFunction((count) => window.replaySounds === count, endSoundCount)
  }
  await p.keyboard.press('ArrowRight')
  assert.equal(await p.evaluate(() => window.replaySounds), endSoundCount)
  await button('Início').click()
  await p.locator('aside .moves').last().getByRole('button').first().click()
  await p.waitForFunction((count) => window.replaySounds === count, endSoundCount + 1)
  await p.locator('.plot button').nth(2).click()
  await p.waitForFunction((count) => window.replaySounds === count, endSoundCount + 2)
  assert.equal(await button('Ativar som').count() + await button('Silenciar som').count(), 0)
  console.log('Reprodução nativa com avanço de tempo, fallback e sons pela seta, lista e gráfico OK')

  const critical = items
    .filter((d) => d.side === game.color && d.reliable && d.loss > 0.15)
    .sort((a, b) => b.loss - a.loss)[0]
  assert.ok(critical)
  await p.locator('.plot button').nth(critical.ply).click()
  await button('Tentar posição').waitFor()
  assert.equal(await p.locator('.moveHeading .moveBadge').innerText(), critical.category)
  assert.equal(await p.locator('.boardFrame .moveBadge').count(), 1)
  await shot('detail')
  await button('Ver melhor lance').click()
  await p.getByText('Posição antes de ' + game.moves[critical.ply - 1].san, { exact: true }).waitFor()
  await p.locator('.reviewSuggestionText b').waitFor({ timeout: 10000 })
  await move(critical.best.pv[0])
  const branch = p.getByRole('region', { name: 'Análise da variante' })
  await branch.locator('.moveBadge').waitFor({ timeout: 10000 })
  await branch.getByText(/Linha avaliada/).waitFor()
  const firstSan = await branch.getByRole('heading', { level: 4 }).evaluate((heading) => heading.firstChild.textContent)
  if (critical.best.pv[1]) {
    await move(critical.best.pv[1])
    await p.waitForFunction((san) => {
      const current = document.querySelector('.reviewVariation .moveHeading')
      return !!current && current.firstChild.textContent !== san
    }, firstSan)
    await button('Desfazer lance').click()
    await p.waitForFunction(
      (san) => document.querySelector('.reviewVariation .moveHeading')?.firstChild.textContent === san,
      firstSan,
    )
  }
  await p.setViewportSize({ width: 360, height: 800 })
  await shot('variation-mobile')
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  await p.setViewportSize({ width: 1280, height: 900 })
  await button('Voltar à partida').click()
  await p.getByRole('button', { name: 'Tentar posição', exact: true }).waitFor()
  assert.deepEqual((await records('positions')).flatMap((chunk) => chunk.items), items)
  console.log('Melhor lance, análise da variante e retorno à análise registrada OK')
  await button('Tentar posição').click()
  await move(game.moves[critical.ply - 1].uci)
  await p.getByText(/Tente outro lance/).waitFor()
  assert.equal(await button('Ver comparação').count(), 0)
  await move(critical.best.pv[0])
  await button('Ver comparação').click()
  await p.setViewportSize({ width: 360, height: 800 })
  await shot('detail-mobile')
  await p.setViewportSize({ width: 1280, height: 900 })
  await p.getByText('Treinar meu erro').click()
  await button('Pedir dica').waitFor()
  await shot('train-own')
  await move(critical.best.pv[0])
  await p.getByText('Muito bem!').waitFor()
  await shot('feedback')
  await button('Concluir treino').click()
  await p.getByText('Últimas tentativas').waitFor()
  await p.reload()
  await p.getByText('Últimas tentativas').waitFor()
  const attempts = await records('attempts')
  assert.equal(attempts.length, 1)
  assert.ok(attempts[0].correct && !attempts[0].help && Date.parse(attempts[0].due) > Date.now())
  console.log('Exercício real com revisão agendada', attempts[0].due)
  await shot('learn')
  await visit('progress')
  await button('Precisão').click()
  await p.getByText(/decisões válidas em 1/).waitFor()
  await p.getByLabel('Meta de rating').fill('1600')
  await button('Salvar meta').click()
  await p.getByText(/Meta de rating · 1600/).waitFor()
  await shot('progress')
  await p.setViewportSize({ width: 360, height: 800 })
  await shot('progress-mobile')
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  await p.setViewportSize({ width: 1280, height: 900 })
  await visit('coach/' + game.id + '/' + critical.ply)
  await button('Que resposta eu deveria prever?').click()
  await button('Limpar conversa').waitFor()
  await p.locator('.dialogue .moves button').first().click()
  await p.getByText(/Linha de análise/).waitFor()
  await shot('coach')
  await p.setViewportSize({ width: 360, height: 800 })
  await shot('coach-mobile')
  p.once('dialog', (d) => d.accept())
  await button('Limpar conversa').click()
  await button('Limpar conversa').waitFor({ state: 'detached' })
  assert.equal((await records('threads')).length, 0)
  console.log('Professor sem chave, variante clicável e exclusão OK')
  if (!process.env.PGN_PATH) {
    await visit('review/' + game.id + '/' + critical.ply + '/' + runs[0].id)
    await button('Aprofundar lance').click()
    await button('Mostrar análise original').waitFor({ timeout: 12000 })
    const stored = (await records('positions'))[0].items[critical.ply - 1]
    const { deeper, ...base } = stored
    assert.deepEqual(base, critical)
    assert.equal(deeper.ply, critical.ply)
    assert.equal((await records('runs'))[0].at, runs[0].at)
    await p.getByText('Perguntar ao professor').click()
    await button('Por que esse lance?').click()
    await button('Limpar conversa').waitFor()
    assert.ok(p.url().endsWith('/' + runs[0].id + '/deep'))
    console.log('Aprofundamento separado, análise original e Professor na variante correta OK')
  }
  await visit('games/import')
  await button('PGN').click()
  await p.locator('textarea').fill([688, 704].map((rating, i) =>
    '[Event "Escala sintética"]\n[White "FixtureRating"]\n[Black "FixtureAdversário"]\n[Date "2025.12.' +
    (i + 10) + '"]\n[WhiteElo "' + rating + '"]\n[Result "1-0"]\n\n1. e4 e5 1-0',
  ).join('\n\n'))
  await button('Importar PGN').click()
  await p.getByText(/2 novas partidas/).waitFor()
  await visit('progress')
  await p.getByLabel('Plataforma · ritmo · perfil').selectOption(
    await p.getByRole('option', { name: /FixtureRating/i }).getAttribute('value'),
  )
  assert.deepEqual(await p.locator('.trendAxis small').allTextContents(), ['685', '690', '695', '700', '705'])
  await p.getByRole('button', { name: /688.*FixtureAdversário/i }).click()
  await p.getByRole('status').filter({ hasText: /688/ }).waitFor()
  await p.setViewportSize({ width: 360, height: 800 })
  await shot('rating-axis-mobile')
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  console.log('Escala do rating e seleção exata no gráfico móvel OK')
  assert.deepEqual(errors, [])
} catch (e) {
  console.error(errors, (await p.locator('body').innerText()).slice(-750))
  throw e
} finally {
  await browser.close()
}
