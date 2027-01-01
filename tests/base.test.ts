import test from 'node:test'
import assert from 'node:assert/strict'
import { Chess } from 'chess.js'
import { basic, example, outcome } from '../src/domain/base'
test('exemplo legal e resultado por cor', () => {
  const board = new Chess(example.initialFen)
  for (const m of example.moves) assert.equal(board.move(m.uci).after, m.fen)
  assert.ok(board.isCheckmate())
  assert.equal(outcome(example), 'Derrota')
  assert.equal(outcome({ ...example, color: 'w' }), 'Vitória')
})
test('mate de última fileira com solução única', () => {
  const board = new Chess(basic.fen)
  assert.deepEqual(
    board
      .moves({ verbose: true })
      .filter((m) => m.san.endsWith('#'))
      .map((m) => m.lan),
    [basic.solution],
  )
})
