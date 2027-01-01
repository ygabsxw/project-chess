import { parsePgnBatch } from './pgn'
import type { GameColor } from './game'
self.onmessage = ({ data }: { data: { pgn: string; color: GameColor } }) => {
  self.postMessage(parsePgnBatch(data.pgn, data.color))
}
