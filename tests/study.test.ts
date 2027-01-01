import test from 'node:test'
import assert from 'node:assert/strict'
import { readStudy, studyPgn, studyTasks } from '../src/domain/study'
test('cartão e PGN preservam linha legal e posição inicial', () => {
  const data = readStudy('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1')
  const study = { ...data, id: 'id', name: 'Final', notes: 'peões', collection: 'A', moves: ['a1a8'] }
  assert.equal(studyTasks([study])[0].solution, 'a1a8')
  assert.deepEqual(readStudy(studyPgn(study)), { ...data, moves: study.moves })
  assert.throws(() => readStudy('1. e5'))
})
