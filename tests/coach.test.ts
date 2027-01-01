import test from 'node:test'
import assert from 'node:assert/strict'
import { example } from '../src/domain/base'
import { evidence, validateGuidance, explain } from '../src/domain/coach'
const line = { pv: ['e2e4', 'e7e5'], score: { cp: 30 }, depth: 10, nodes: 200 }
const d = evidence(example, 1, { ply: 1, best: line, played: line, alternatives: [] })
test('professor exige evidência da jogada e adaptação ao nível', () => {
  assert.throws(() => evidence(example, 1, {}))
  assert.throws(() => evidence(example, 1, { ...d, played: { ...line, pv: ['d2d4'] } }))
  assert.throws(() => evidence(example, 1, { ...d, played: { ...line, depth: 2 } }))
  assert.notEqual(
    explain(example, d, 'Por quê?', 'Avançado').text,
    explain(example, d, 'Por quê?', 'Iniciante').text,
  )
})
test('IA só escolhe prefixo do motor e pergunta sem avaliação inventada', () => {
  const suggestion = { focus: 'resposta', line: ['e2e4'], reflection: 'Qual é a ameaça imediata?' }
  const verify = (args: unknown) => validateGuidance(args, example.initialFen, d)
  assert.deepEqual(verify(suggestion), suggestion)
  for (const line of [['e2e5'], ['d2d4'], ['e2e4', 'c7c5']])
    assert.throws(() => verify({ ...suggestion, line }))
  assert.throws(() => verify({ ...suggestion, reflection: 'Por que +5.5?' }))
})
