import { z } from 'zod'
import type { Game } from './game'
import { decide, formatScore, sanLine, type Decision } from './review'

export const levels = ['Iniciante', 'Intermediário', 'Avançado'] as const
export const questions = [
  'Por que esse lance?',
  'Que resposta eu deveria prever?',
  'Como treinar esse tema?',
]
export type Focus = 'decisão' | 'resposta' | 'treino'
const lineSchema = z.strictObject({
  score: z.union([
    z.strictObject({
      mate: z
        .int()
        .min(-500)
        .max(500)
        .refine((x) => x !== 0),
    }),
    z.strictObject({ cp: z.int().min(-32000).max(32000) }),
  ]),
  depth: z.int().positive().max(300),
  nodes: z.int().nonnegative(),
  pv: z
    .array(z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/))
    .min(1)
    .max(10),
})
export const outputSchema = z.strictObject({
  focus: z.enum(['decisão', 'resposta', 'treino']),
  line: z
    .array(z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/))
    .min(1)
    .max(6),
  reflection: z.string().min(8).max(160),
})
export type Guidance = z.infer<typeof outputSchema>
export type Answer = {
  text: string
  line: string[]
  origin: 'Stockfish' | 'Stockfish + IA'
  warning?: string
}
export function evidence(g: Game, ply: number, raw: unknown) {
  const x = z
    .object({
      ply: z.literal(ply),
      best: lineSchema,
      played: lineSchema,
      alternatives: z.array(lineSchema).max(4),
    })
    .parse(raw)
  const d = decide(g, ply, [x.best, ...x.alternatives], x.played)
  if (!d.reliable) throw new Error('Faltam avaliações comparáveis.')
  return d
}
export function validateGuidance(raw: unknown, fen: string, d: Decision) {
  const a = outputSchema.parse(raw)
  const known = [d.best, d.played, ...d.alternatives].some((l) => a.line.every((u, i) => u === l.pv[i]))
  if (
    !known ||
    !sanLine(fen, a.line).length ||
    !/^([\p{L} ,’-]+)\?$/u.test(a.reflection) ||
    /mate|avaliação|ganh|perd|obrigat|sempre|nunca|roque|vence/i.test(a.reflection)
  )
    throw Error('Orientação sem evidência.')
  return a
}
export function explain(g: Game, d: Decision, question: string, level: string, ai?: Guidance): Answer {
  const fen = g.moves[d.ply - 2]?.fen || g.initialFen
  const first = sanLine(fen, d.best.pv),
    played = sanLine(fen, d.played.pv)
  if (!d.reliable || !first.length || !played.length)
    throw new Error('A análise ainda não confirmou essa posição.')
  const focus =
    ai?.focus ||
    (/trein|estud|pratic/i.test(question)
      ? 'treino'
      : /respost|prever|ameaç|advers/i.test(question)
        ? 'resposta'
        : 'decisão')
  const reply = played[1]
    ? 'Após ' + played[0] + ', o motor considerou ' + played[1] + ' como resposta. '
    : 'A análise não confirmou uma continuação para o lance jogado. '
  const plan =
    'Volte à posição anterior a ' +
    played[0] +
    ', procure dois lances candidatos e imagine uma resposta para cada um. Depois compare com ' +
    first[0] +
    '. '
  const intro = focus === 'treino' ? plan : focus === 'resposta' ? reply : ''
  const depth = level === 'Iniciante' ? 2 : level === 'Intermediário' ? 4 : 6
  const extra =
    level === 'Avançado'
      ? ' Avaliação das brancas na linha principal e na jogada, respectivamente, ' +
        formatScore(d.best.score) +
        ' e ' +
        formatScore(d.played.score) +
        '. Profundidades ' +
        d.best.depth +
        ' e ' +
        d.played.depth +
        '.'
      : level === 'Intermediário'
        ? ' A diferença estimada entre as escolhas foi de ' +
          (d.loss * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) +
          ' pontos percentuais.'
        : ''
  const text = intro + d.explanation + extra + (ai ? ' ' + ai.reflection : '')
  return {
    text,
    line: ai?.line || (focus === 'resposta' ? d.played.pv : d.best.pv).slice(0, depth),
    origin: ai ? 'Stockfish + IA' : 'Stockfish',
  }
}
