import type { Game } from './game'
import { engineVersion, type Preset } from './engine'
import { METRIC_VERSION, type Decision } from './review'
export type Run = {
  id: string
  gameId: string
  preset: Preset
  engine: string
  metric: string
  progress: number
  at: string
  status: 'partial' | 'completed' | 'failed'
  started: string
  message?: string
}
export type Chunk = { id: string; run: string; offset: number; items: Decision[] }
export type Report = Run & { decisions: Decision[] }
export const chunkSize = 40
export function reports(runs: Run[], chunks: Chunk[]): Report[] {
  return runs
    .filter((r) => r.engine === engineVersion && r.metric === METRIC_VERSION)
    .sort((a, b) => b.at.localeCompare(a.at))
    .map((r) => ({
      ...r,
      decisions: chunks
        .filter((c) => c.run === r.id)
        .sort((a, b) => a.offset - b.offset)
        .flatMap((c) => c.items),
    }))
    .filter((r) => r.progress === r.decisions.length && r.decisions.every((d, i) => d.ply === i + 1))
}
export function complete(game: Game, all: Report[]) {
  return all.find(
    (r) => r.gameId === game.id && r.status === 'completed' && r.progress === game.moves.length,
  )
}
