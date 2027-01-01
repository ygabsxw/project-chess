import test from 'node:test'
import assert from 'node:assert/strict'
import { plan } from '../src/domain/planner'
import { defaults, basic } from '../src/domain/base'
import type { Attempt } from '../src/domain/training'
test('plano mantém o orçamento, prioriza vencidos e evita antecipar revisões', () => {
  const tasks = ['Tática', 'Finais', 'Abertura', 'Estratégia'].map((theme, i) => ({
    ...basic,
    id: String(i),
    lines: [[basic.solution]],
    theme,
    difficulty: 1,
    gameId: i === 1 ? 'game' : undefined,
  }))
  const attempts = [
    { exercise: '0', due: '2026-03-01' },
    { exercise: '2', due: '2025-01-01' },
  ] as Attempt[]
  const result = plan(tasks, attempts, { ...defaults, minutes: 5 }, Date.parse('2026-01-01'))
  assert.deepEqual(
    result.tasks.map((t) => t.id),
    ['2', '1'],
  )
})
