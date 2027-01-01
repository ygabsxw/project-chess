import { Chess } from 'chess.js'
import type { Game } from './game'
export type Profile = {
  id: string
  minutes: number
  dark: boolean
  level: string
  weekly: number
  preset?:import("./engine").Preset
  focus: string
}
export const defaults: Profile = {
  id: 'me',
  minutes: 10,
  dark: false,
  level: 'Iniciante',
  weekly: 4,
  focus: 'Equilibrado',
}
export const sources = { chesscom: 'Chess.com', lichess: 'Lichess', pgn: 'PGN' }
export const opponent = (g: Game) => (g.color === 'w' ? g.black : g.white)
export const outcome = (g: Game) =>
  g.result === '1/2-1/2' ? 'Empate' : (g.result === '1-0') === (g.color === 'w') ? 'Vitória' : 'Derrota'
export const date = (iso?: string | null) =>
  iso ? new Date(iso.length === 10 ? iso + 'T12:00:00' : iso).toLocaleDateString('pt-BR') : 'Sem data'
export function download(name: string, content: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
function sample(): Game {
  const c = new Chess()
  const initialFen = c.fen()
  const moves = 'e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#'.split(' ').map((san) => {
    const m = c.move(san)
    return { san, uci: m.lan, fen: c.fen() }
  })
  return {
    id: 'example',
    provider: 'pgn',
    white: 'Brancas',
    black: 'Pretas',
    result: '1-0',
    color: 'b',
    initialFen,
    moves,
    endedAt: null,
    speed: 'Exemplo',
    opening: 'Mate pastor',
    pgn: c.pgn(),
  }
}
export const example = sample()
export const basic = {
  id: 'backrank',
  fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1',
  title: 'Mate na última fileira',
  prompt: 'Jogue de brancas e dê xeque-mate em um lance.',
  hint: 'O rei está preso atrás dos próprios peões. Use a coluna aberta.',
  solution: 'a1a8',
}
export function pace(speed:string){
 const names:Record<string,string>={unknown:'Ritmo não informado',rapid:'Rápida',daily:'Diária',classical:'Clássica',bullet:'Bullet',blitz:'Blitz',ultraBullet:'Ultrabullet',correspondence:'Por correspondência'}
 return Object.hasOwn(names,speed)?names[speed]:speed
}
