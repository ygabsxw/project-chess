import test from 'node:test'
import assert from 'node:assert/strict'
import { parseInfo } from '../src/domain/engine'
test('UCI normaliza pontuação e mate para as brancas e ignora limites', () => {
  const line = 'info depth 16 multipv 1 score cp 123 nodes 234 pv e7e5 g1f3'
  assert.deepEqual(parseInfo(line, 'b')?.line.score, { cp: -123 })
  assert.deepEqual(parseInfo(line.replace('cp 123', 'mate -2'), 'b')?.line.score, { mate: 2 })
  assert.equal(parseInfo(line.replace('nodes', 'lowerbound nodes'), 'w'), undefined)
})

test('mantém a avaliação de bestmove em uma iteração MultiPV incompleta e repete uma busca sem PV', async (t) => {
  const { Engine } = await import('../src/domain/engine')
  let count = 0
  class WorkerStub {
    onmessage?: (event: { data: string }) => void
    postMessage(command: string) {
      if (!command.startsWith('go ')) return
      count++
      if (count > 1)
        for (const data of [
          'info depth 10 multipv 1 score cp 20 nodes 130 pv e2e4',
          'info depth 11 multipv 1 score cp 28 nodes 210 pv d2d4',
        ])
          this.onmessage?.({ data })
      this.onmessage?.({ data: 'bestmove e2e4' })
    }
  }
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'Worker')
  Object.defineProperty(globalThis, 'Worker', { value: WorkerStub, configurable: true })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'Worker', previous)
    else Reflect.deleteProperty(globalThis, 'Worker')
  })
  const { DEFAULT_POSITION } = await import('chess.js')
  const result = await new Engine().search(DEFAULT_POSITION, [], { ms: 100, pv: 2 })
  assert.equal(count, 2)
  assert.deepEqual(
    result.map((l) => l.pv[0]),
    ['e2e4', 'd2d4'],
  )
})
