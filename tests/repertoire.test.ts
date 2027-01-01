import assert from 'node:assert/strict'
import test from 'node:test'
import { parsePgn } from '../src/domain/pgn'
import {
  compareRepertoire,
  classicGames,
  exportRepertoirePgn,
  importRepertoirePgn,
  openingLibrary,
  repertoireGroup,
  repertoireTaskId,
  repertoireTasks,
  repertoireTree,
  START_FEN,
  traceRepertoire,
  type RepertoireLine,
} from '../src/domain/repertoire'

test('exporta partidas históricas encerradas com os jogadores e o resultado', () => {
  for (const line of classicGames) {
    const game = parsePgn(exportRepertoirePgn(line))
    assert.equal(game.white, line.historical?.white)
    assert.equal(game.black, line.historical?.black)
    assert.equal(game.result, line.historical?.result)
    assert.equal(game.moves.at(-1)?.san.endsWith('#'), true)
  }
})

function line(id: string, moves: string[], overrides: Partial<RepertoireLine> = {}): RepertoireLine {
  return {
    id,
    name: id,
    moves,
    color: 'w',
    repertoire: 'Para jogar',
    initialFen: START_FEN,
    notes: '',
    tags: [],
    ...overrides,
  }
}

test('une transposições legais, conserva alternativas e gera exercício com ID estável', () => {
  const a = line('Reti', ['g1f3', 'd7d5', 'd2d4', 'g8f6', 'c2c4', 'e7e6'])
  const b = line('Peão da dama', ['d2d4', 'g8f6', 'g1f3', 'd7d5', 'g2g3', 'c7c5'])
  const fenA = traceRepertoire(a.initialFen, a.moves)[4]
  const fenB = traceRepertoire(b.initialFen, b.moves)[4]
  assert.equal(fenA.key, fenB.key)
  const tree = repertoireTree([a, b])
  const position = tree.get(fenA.key)!
  assert.equal(position.parents.size, 2)
  assert.deepEqual([...position.edges.keys()].sort(), ['c2c4', 'g2g3'])

  const id = repertoireTaskId(repertoireGroup(a), position.key)
  const exercise = repertoireTasks([a, b]).find((task) => task.id === id)
  assert.ok(exercise)
  assert.equal(exercise.theme, 'Abertura')
  assert.deepEqual(exercise.lines, [
    ['c2c4', 'e7e6'],
    ['g2g3', 'c7c5'],
  ])
  assert.equal(repertoireTasks([b, a]).find((task) => task.id === id)?.id, exercise.id)
  assert.notEqual(repertoireTaskId(repertoireGroup({ ...a, color: 'b' }), position.key), id)
  assert.notEqual(
    repertoireTaskId(repertoireGroup({ ...a, repertoire: 'Outra coleção' }), position.key),
    id,
  )
})

test('preserva direitos de roque, en passant legal e o histórico das repetições', () => {
  const free = traceRepertoire('4k3/8/8/3pP3/8/8/8/4K2R w K d6 0 1', [])[0]
  const noCastling = traceRepertoire('4k3/8/8/3pP3/8/8/8/4K2R w - d6 0 1', [])[0]
  const noEp = traceRepertoire('4k3/8/8/3pP3/8/8/8/4K2R w K - 0 1', [])[0]
  assert.notEqual(free.key, noCastling.key)
  assert.notEqual(free.key, noEp.key)

  const repeated = line('Repetição', ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'e2e4'])
  const frames = traceRepertoire(repeated.initialFen, repeated.moves)
  assert.deepEqual(frames[0].fen.split(' ').slice(0, 4), frames[4].fen.split(' ').slice(0, 4))
  assert.notEqual(frames[0].key, frames[4].key)
  assert.deepEqual([...repertoireTree([repeated]).get(frames[4].key)!.edges.keys()], ['e2e4'])
})

test('compara um desvio próprio sem confundi-lo com erro e reconhece retorno por transposição', () => {
  const preparation = line('Italiano', ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'd2d3'])
  const game = parsePgn('1. e4 e5 2. Bc4 Nc6 3. Nf3 Nf6 4. d3 1-0')
  const unfamiliar = parsePgn('1. a4 e5 2. h4 1-0')
  const comparison = compareRepertoire([preparation], [game, unfamiliar, { ...game, color: 'b' }])
  assert.equal(comparison.covered, 2)
  assert.equal(comparison.matching, 1)
  assert.equal(comparison.deviations.length, 2)
  assert.deepEqual(comparison.deviations[0], {
    gameId: game.id,
    ply: 3,
    played: 'Bc4',
    prepared: ['Nf3'],
    returnsToBook: true,
  })
  assert.equal(comparison.deviations[1].returnsToBook, false)
})

test('importa e exporta PGN de estudo com FEN e comentários, sem criar uma partida', () => {
  const source =
    '[Event "Promoção de estudo"]\n[SetUp "1"]\n[FEN "7k/P7/8/8/8/8/8/K7 w - - 0 1"]\n\n{Plano inicial} 1. a8=Q+ {Uma nova dama} *'
  const imported = importRepertoirePgn(source)
  assert.equal(imported.name, 'Promoção de estudo')
  assert.equal(imported.notes, 'Plano inicial')
  assert.deepEqual(imported.moves, ['a7a8q'])
  assert.equal(imported.ideas?.[1], 'Uma nova dama')
  const annotated = exportRepertoirePgn(line('estudo', imported.moves, imported))
  assert.match(annotated, /\[FEN "7k\/P7/gu)
  assert.match(annotated, /Uma nova dama/u)
  assert.deepEqual(importRepertoirePgn(annotated), imported)
  assert.throws(() => importRepertoirePgn('[Variant "Atomic"]\n\n1. e4 *'), /regras de xadrez padrão/u)
  assert.throws(() => traceRepertoire(START_FEN, ['e2e5']), /lance ilegal/u)
})

test('todas as linhas comentadas da biblioteca podem ser praticadas com a cor proposta', () => {
  assert.deepEqual(new Set(openingLibrary.map((entry) => entry.color)), new Set(['w', 'b']))
  for (const opening of openingLibrary) {
    const tasks = repertoireTasks([opening])
    assert.ok(tasks.length > 2, opening.name)
    for (const task of tasks) {
      assert.equal(task.fen.split(' ')[1], opening.color)
      for (const response of task.lines) assert.doesNotThrow(() => traceRepertoire(task.fen, response))
    }
  }
})
