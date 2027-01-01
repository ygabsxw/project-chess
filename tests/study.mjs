import { chromium, devices, webkit } from '@playwright/test'
import assert from 'node:assert/strict'
import { signInForTest } from './session.mjs'
const browser = process.env.CHESS_WEBKIT ? await webkit.launch() : await chromium.launch({ channel: 'chrome' })
const p = await browser.newPage(process.env.CHESS_WEBKIT
  ? devices['iPhone 15 Pro']
  : { viewport: { width: 390, height: 840 }, hasTouch: true })
await p.addInitScript(() => {
  window.moveSounds = 0
  window.nativeMoveSounds = 0
  window.nativePlaybackStarts = 0
  const bytesByUrl = new Map()
  const observedPlayers = new WeakSet()
  const createURL = URL.createObjectURL
  URL.createObjectURL = function (blob) {
    const url = createURL.call(this, blob)
    if (blob.type === 'audio/wav') bytesByUrl.set(url, blob.size)
    return url
  }
  const nativePlay = HTMLMediaElement.prototype.play
  HTMLMediaElement.prototype.play = function (...args) {
    if (this.src.startsWith('blob:') && !observedPlayers.has(this)) {
      this.addEventListener('play', () => window.nativePlaybackStarts++)
      observedPlayers.add(this)
    }
    return nativePlay.apply(this, args).then(() => {
      if (!this.src.startsWith('blob:')) return
      window.moveSounds++
      window.nativeMoveSounds++
      window.pieceSoundBytes = bytesByUrl.get(this.src)
      window.pieceSoundDuration = this.duration
      window.nativeMovePlayback = { player: this, start: this.currentTime }
    })
  }
  const play = AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start = function (...args) {
    window.moveSounds++
    window.pieceSoundBytes = undefined
    window.pieceSoundDuration = this.buffer.duration
    return play.apply(this, args)
  }
})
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
  const clips = await p.evaluate(async () => Object.fromEntries(await Promise.all(
    ['move', 'capture', 'check', 'promotion'].map(async (sound) => {
      const response = await fetch('/offline/' + sound + '.wav')
      const context = new OfflineAudioContext(1, 1, 48000)
      const data = await response.arrayBuffer()
      const bytes = data.byteLength
      const audio = await context.decodeAudioData(data)
      const samples = audio.getChannelData(0)
      let peak = 0
      for (const sample of samples) peak = Math.max(peak, Math.abs(sample))
      const onset = samples.findIndex((sample) => Math.abs(sample) >= peak * 0.04)
      return [sound, { bytes, duration: audio.duration, onset: onset / audio.sampleRate, peak }]
    }),
  )))
  assert.equal(new Set(Object.values(clips).map(({ bytes }) => bytes)).size, 4)
  for (const { onset, peak } of Object.values(clips)) {
    assert.ok(peak > 0 && onset >= 0 && onset < 0.015)
  }
  let expectedSounds = 0
  const expectSound = async (sound) => {
    await p.waitForFunction((count) => window.moveSounds === count, ++expectedSounds)
    const played = await p.evaluate(() => ({ bytes: window.pieceSoundBytes, duration: window.pieceSoundDuration }))
    if (played.bytes !== undefined) assert.equal(played.bytes, clips[sound].bytes, sound)
    else assert.ok(Math.abs(played.duration - clips[sound].duration) < 0.002, sound)
  }
  await visit('train')
  await move('a1a2')
  await p.getByText(/não resolveu a posição/).waitFor()
  await expectSound('move')
  assert.equal(await p.getByText('Linha aceita').count(), 0)
  assert.equal(await p.getByText('A torre domina a oitava fileira.').count(), 0)
  await p.locator('[data-square="a1"][aria-label*="torre" i]').waitFor()
  await p.screenshot({ path: '/tmp/chess-train-retry.png' })
  await move('a1a8')
  await p.getByText('Muito bem!').waitFor()
  await expectSound('check')
  await visit('review/example/6')
  await move('h5h7')
  await expectSound('capture')
  await button('Voltar à partida').tap()
  await move('c4f7')
  await expectSound('check')
  await button('Voltar à partida').tap()
  await button('Próximo').tap()
  await expectSound('check')
  await visit('games/import')
  await button('PGN').tap()
  await p.locator('textarea').fill(
    '[Event "Promoção sintética"]\n[SetUp "1"]\n[FEN "7k/P7/8/8/8/8/8/6K1 w - - 0 1"]\n[Result "1-0"]\n\n1. a8=Q+ 1-0',
  )
  await button('Importar PGN').tap()
  await p.getByText(/Revisar contra/).click()
  await move('a7a8')
  const picker = p.getByRole('dialog', { name: 'Promover peão' })
  await picker.waitFor()
  assert.equal(await p.evaluate(() => window.moveSounds), expectedSounds)
  await picker.getByRole('button', { name: 'Dama', exact: true }).tap()
  await expectSound('promotion')
  await button('Anterior').tap()
  await button('Próximo').tap()
  await expectSound('promotion')
  assert.ok(await p.evaluate(() => window.nativeMoveSounds > 0))
  await p.waitForFunction(() => {
    const playback = window.nativeMovePlayback
    return playback && !playback.player.muted && playback.player.currentTime > playback.start
  })
  await visit('games/import')
  await button('PGN').tap()
  await p.locator('textarea').fill(
    '[Event "Capturas consecutivas sintéticas"]\n[White "Brancas"]\n[Black "Pretas"]\n[Result "1/2-1/2"]\n\n1. e4 d5 2. exd5 Qxd5 1/2-1/2',
  )
  await button('Importar PGN').tap()
  await p.getByText('Revisar contra Pretas').click()
  let playbackStarts = await p.evaluate(() => window.nativePlaybackStarts)
  for (const sound of ['move', 'move', 'capture', 'capture']) {
    await button('Próximo').tap()
    await expectSound(sound)
    await p.waitForFunction((count) => window.nativePlaybackStarts === count, ++playbackStarts)
    await p.waitForFunction(() => {
      const { player, start } = window.nativeMovePlayback
      return !player.muted && !player.seeking && player.currentTime > start
    })
  }
  await p.waitForFunction(() => window.nativeMovePlayback.player.ended)
  await button('Anterior').tap()
  await expectSound('capture')
  await p.waitForFunction((count) => window.nativePlaybackStarts === count, playbackStarts + 1)
  console.log('Reinício do áudio nativo em movimentos e capturas consecutivos OK')
  await visit('repertoire/catalog')
  await p.getByRole('status').filter({ hasText: '3.865' }).waitFor()
  await p.getByLabel('Nome ou código da abertura').fill('B90')
  await p.getByRole('link', { name: /najdorf/i }).first().click()
  await p.getByRole('heading', { name: /najdorf/i, level: 1 }).waitFor()
  await button('Adicionar ao repertório').waitFor()
  await visit('repertoire/classics')
  await p.getByRole('link', { name: /a partida da ópera/i }).click()
  await p.getByRole('heading', { name: 'A partida da Ópera' }).waitFor()
  await p.locator('.moves button').last().click()
  await p.locator('[data-square="d8"][aria-label*="torre" i]').waitFor()
  await visit('review/example/6')
  await p.locator('.controls').getByRole('button', { name: 'Próximo', exact: true }).waitFor()
  await p.locator('.moves button').nth(5).tap()
  const board = await p.locator('.boardFrame').boundingBox()
  assert.ok(board && board.y >= 0 && board.y + board.height < 760)
  await p.getByText('Salvar posição da partida como estudo').click()
  await p.getByLabel('Título').fill('Ataque duplo em f7')
  await move('h5f7')
  await expectSound('check')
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
  console.log('Sons de movimento, captura, xeque e promoção, tentativas, catálogo e sessão OK')
} catch (e) {
  console.log((await p.locator('body').innerText()).slice(0, 900))
  throw e
} finally {
  await browser.close()
}
