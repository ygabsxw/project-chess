import { Chess } from 'chess.js'
import type { Game } from './game'
import type { Line } from './review'
export const presets = {
  Rápida: { ms: 100, pv: 2 },
  Completa: { ms: 360, pv: 3 },
  Profunda: { ms: 1400, pv: 4 },
}
export type Preset = keyof typeof presets
export const engineVersion = 'stockfish.js-19.0.2-lite-single-nn-61e7af4bb97d'
export function parseInfo(text: string, side: 'w' | 'b') {
  const score = text.match(/ score (mate|cp) (-?\d+) /)
  const pv = text.split(' pv ')[1]
  const depth = Number(text.match(/ depth (\d+)/)?.[1])
  const index = Number(text.match(/ multipv (\d+)/)?.[1] || 1)
  if (!score || !pv || !depth || /bound /.test(text)) return
  const value = Number(score[2]) * (side === 'w' ? 1 : -1)
  const line: Line = {
    pv: pv.trim().split(/\s+/).slice(0, 10),
    depth,
    nodes: Number(text.match(/ nodes (\d+)/)?.[1] || 0),
    score: score[1] === 'cp' ? { cp: value } : { mate: value },
  }
  return { line, index }
}
export class Engine {
  private worker = new Worker('/engine/stockfish-19-lite-single.js')
  private pending?: (e: Error) => void
  private closed = false
  private send(text: string) {
    this.worker.postMessage(text)
  }
  private wait(command: string, done: (s: string) => boolean) {
    return new Promise<void>((resolve, reject) => {
      if (this.closed) return reject(new Error('Motor interrompido.'))
      const finish = (e?: Error) => {
        clearTimeout(timer)
        this.pending = undefined
        this.worker.onmessage = null
        this.worker.onerror = null
        if (e) reject(e)
        else resolve()
      }
      const timer = setTimeout(
        () => finish(new Error('Tempo de resposta do motor excedido. Retome a análise.')),
        25000,
      )
      this.pending = finish
      this.worker.onerror = () =>
        finish(new Error('Não foi possível iniciar o Stockfish. Confira a instalação e a conexão.'))
      this.worker.onmessage = (e) => {
        if (done(String(e.data).trim())) finish()
      }
      this.send(command)
    })
  }
  async init() {
    await this.wait('uci', (s) => s === 'uciok')
    this.send('setoption name Hash value 16')
    this.send('ucinewgame')
    await this.wait('isready', (s) => s === 'readyok')
  }
  stop() {
    this.closed = true
    this.pending?.(new Error('Análise pausada.'))
    this.worker.terminate()
  }
  async search(
    initial: string,
    history: string[],
    budget: { ms: number; pv: number },
    restrict?: string,
    retry = true,
  ): Promise<Line[]> {
    const side = (history.length % 2 === 0) === (initial.split(' ')[1] === 'w') ? 'w' : 'b'
    this.send('setoption name MultiPV value ' + (restrict ? 1 : budget.pv))
    this.send('position fen ' + initial + (history.length ? ' moves ' + history.join(' ') : ''))
    const lines = new Map<number, Line>()
    const byMove = new Map<string, Line>()
    let best = ''
    await this.wait('go movetime ' + budget.ms + (restrict ? ' searchmoves ' + restrict : ''), (s) => {
      const info = parseInfo(s, side)
      if (info) {
        lines.set(info.index, info.line)
        byMove.set(info.line.pv[0], info.line)
      }
      if (!s.startsWith('bestmove ')) return false
      best = s.split(' ')[1]
      return true
    })
    const ordered = Array.from(lines.values())
    // A partial last iteration can reorder MultiPV before the final bestmove.
    const chosen = byMove.get(best)
    if (!chosen || (restrict && restrict !== best)) {
      if (retry && !this.closed) return this.search(initial, history, budget, restrict, false)
      throw Error('O motor não confirmou uma variante. Tente retomar com mais tempo.')
    }
    const alternatives = [...new Set(ordered.map((l) => l.pv[0]))]
      .filter((move) => move !== best)
      .map((move) => byMove.get(move)!)
      .filter((line) => line.depth >= chosen.depth - 1)
      .slice(0, budget.pv - 1)
    return [chosen, ...alternatives]
  }
  async compare(game: Game, ply: number, preset: Preset, alternative?: string) {
    const history = game.moves.slice(0, ply - 1).map((m) => m.uci)
    const fen = game.moves[ply - 2]?.fen || game.initialFen
    const uci = alternative || game.moves[ply - 1].uci
    return this.comparePosition(game.initialFen, history, fen, uci, preset)
  }
  async comparePosition(initialFen: string, history: string[], fen: string, uci: string, preset: Preset) {
    const budget = presets[preset]
    const lines = await this.search(initialFen, history, budget)
    const played =
      lines.find((l) => l.pv[0] === uci) || (await this.search(initialFen, history, budget, uci))[0]
    for (const line of [...lines, played]) {
      const c = new Chess(fen)
      for (const move of line.pv) c.move(move)
    }
    return { lines, played }
  }
}
