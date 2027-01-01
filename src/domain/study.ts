import { Chess } from 'chess.js'
import type { Exercise } from './training'
export type Study = {
  id: string
  name: string
  collection: string
  notes: string
  fen: string
  moves: string[]
}
export function readStudy(input: string) {
  const chess = new Chess()
  if (input.trim().split(/\s+/)[0]?.split('/').length === 8) chess.load(input.trim())
  else chess.loadPgn(input.trim(), { strict: true })
  const moves = chess.history({ verbose: true })
  if (moves.length > 160) throw Error('Escolha uma linha de até 160 meios-lances.')
  const fen = moves[0]?.before || chess.fen()
  const root = new Chess(fen)
  const other = root.turn() === 'w' ? 'b' : 'w'
  const king = root
    .board()
    .flat()
    .find((p) => p?.color === other && p.type === 'k')
  if (!king || root.isAttacked(king.square, root.turn())) throw new Error('Posição ilegal.')
  return { fen, moves: moves.map((m) => m.lan) }
}
export function studyPgn(study: Study) {
  const chess = new Chess(study.fen)
  chess.setHeader('Event', study.name.replace(/["\\\n\r]/g, ' '))
  if (study.notes) chess.setComment(study.notes.replace(/[{}]/g, ''))
  for (const move of study.moves) chess.move(move)
  return chess.pgn()
}
export function studyTasks(studies: Study[]): Exercise[] {
  return studies
    .filter((s) => s.moves.length)
    .map((s) => ({
      id: 'study-' + s.id,
      fen: s.fen,
      theme: 'Memória',
      title: s.name,
      prompt: 'Recupere o primeiro lance da sua linha de estudo.',
      lines: [s.moves],
      solution: s.moves[0],
      difficulty: 2,
      hint: 'Considere o plano que você registrou para esta posição.',
      explanation: s.notes || 'Esta é sua linha de estudo. Outras escolhas podem ser jogáveis.',
    }))
}
