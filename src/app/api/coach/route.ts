import { z } from 'zod'
import { isRegistered } from '@/domain/profile'
import { applyAuthCookies, authenticate, readRequestJson, type AuthSession } from '@/server/auth'
import { ApiError, errorResponse, jsonResponse } from '@/server/auth-http'
import { readRecord, recordId } from '@/server/storage'
import { verifyGame } from '@/server/game-input'
import { advise, configuredModel } from '@/server/coach'
import { evidence, explain, levels } from '@/domain/coach'
import { chunkSize, type Run, type Chunk } from '@/domain/runs'
import { engineVersion } from '@/domain/engine'
import { METRIC_VERSION } from '@/domain/review'
import type { Game } from '@/domain/game'
const schema = z.strictObject({
  owner: z.uuid(),
  run: recordId,
  deep: z.boolean().optional(),
  ply: z.int().min(1).max(1000),
  question: z.string().trim().min(1).max(400),
  level: z.enum(levels),
  consent: z.boolean(),
})
export function GET() {
  return jsonResponse({ model: configuredModel() || null })
}
export async function POST(request: Request) {
  let session: AuthSession | null = null
  try {
    const body = schema.safeParse(await readRequestJson(request, 4096))
    if (!body.success) throw new ApiError(400, 'invalid', 'Confira os dados da pergunta.')
    session = await authenticate(request)
    const { owner, run, ply, question, level, consent } = body.data
    if (!session || !isRegistered(session.user) || owner !== session.user.id)
      throw new ApiError(403, 'denied', 'Confira a conta ativa.')
    const absent = new ApiError(
      422,
      'evidence',
      'Sem evidência suficiente. Analise a partida ou aprofunde o lance.',
    )
    const r = (await readRecord(session, 'runs', run))?.data as Run | undefined
    if (
      !r ||
      r.id !== run ||
      r.status !== 'completed' ||
      r.metric !== METRIC_VERSION ||
      r.engine !== engineVersion ||
      !recordId.safeParse(r.gameId).success
    )
      throw absent
    const game = (await readRecord(session, 'games', r.gameId))?.data as Game
    verifyGame(r.gameId, game)
    const offset = Math.floor((ply - 1) / chunkSize) * chunkSize
    const chunk = (await readRecord(session, 'positions', run + '.' + offset))?.data as Chunk | undefined
    if (!chunk || chunk.run !== run || game.moves.length !== r.progress || ply > r.progress) throw absent
    let decision
    try {
      const base = chunk.items[ply - offset - 1]
      decision = evidence(game, ply, body.data.deep ? base?.deeper : base)
    } catch {
      throw absent
    }
    let suggestion, warning
    if (consent) {
      try {
        suggestion = await advise(
          owner,
          game.moves[ply - 2]?.fen || game.initialFen,
          decision,
          question,
          level,
        )
      } catch {
        warning = 'A IA não retornou uma orientação verificável. Veja a explicação do motor.'
      }
    }
    return applyAuthCookies(
      jsonResponse({ ...explain(game, decision, question, level, suggestion), warning }),
      request,
      session,
    )
  } catch (e) {
    return applyAuthCookies(errorResponse(e), request, session)
  }
}
