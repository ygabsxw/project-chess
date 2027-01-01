import { z } from 'zod'
import { parsePgn } from '../domain/pgn'
import { ApiError } from './auth-http'

const name = z.string().min(1).max(160)
const rating = z.int().positive().max(99999).optional()
const gameInput = z.strictObject({
  id: z.string(),
  provider: z.enum(['chesscom', 'lichess', 'pgn']),
  pgn: z.string().max(98304),
  white: name,
  black: name,
  whiteRating: rating,
  blackRating: rating,
  ratingMoment: z.enum(['before', 'after', 'unknown']).optional(),
  color: z.enum(['w', 'b']),
  result: z.enum(['1-0', '0-1', '1/2-1/2']),
  speed: z.string().max(80),
  endedAt: z.iso.datetime().nullable(),
  playedOn: z.iso.date().optional(),
  rated: z.boolean().optional(),
  timeControl: name.optional(),
  termination: name.optional(),
  opening: name.optional(),
  eco: name.optional(),
  url: z.string().max(2048).optional(),
  initialFen: name,
  moves: z
    .array(
      z.strictObject({ san: name, uci: name, fen: name, clockMs: z.int().nonnegative().optional() }),
    )
    .min(1)
    .max(1000),
  favorite: z.boolean().optional(),
  tags: z.array(name).max(100).optional(),
  notes: z.string().max(4000).optional(),
  accountIds: z.array(name).max(16).optional(),
})

export function verifyGame(id: string, data: unknown) {
  const parsed = gameInput.safeParse(data)
  const invalid = new ApiError(
    400,
    'invalid_game',
    'Só é possível salvar uma partida encerrada com lances válidos e resultado consistente.',
  )
  if (!parsed.success || parsed.data.id !== id) throw invalid
  const g = parsed.data
  let legal
  try {
    legal = parsePgn(g.pgn, g.color)
  } catch {
    throw invalid
  }
  if (
    g.initialFen !== legal.initialFen ||
    g.result !== legal.result ||
    g.moves.length !== legal.moves.length ||
    g.moves.some(
      (m, i) =>
        m.uci !== legal.moves[i].uci || m.fen !== legal.moves[i].fen || m.san !== legal.moves[i].san,
    )
  )
    throw invalid
}
