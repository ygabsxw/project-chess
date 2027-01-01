import { useState, useRef, useEffect, useMemo } from 'react'
import { Engine, engineVersion, presets, type Preset } from '@/domain/engine'
import { decide, METRIC_VERSION, type Decision } from '@/domain/review'
import { reports, chunkSize, type Chunk, type Run, type Report } from '@/domain/runs'
import type { Game } from '@/domain/game'
import { row } from './store'
type Write = (items: ReturnType<typeof row>[]) => Promise<void>

export function useAnalysis(
  records: { collection: string; data: { id: string } }[],
  write: Write,
  report: (msg: string) => void,
) {
  const [current, show] = useState<string>()
  const active = useRef<Engine | null>(null)
  const all = useMemo(
    () =>
      reports(
        records.filter((r) => r.collection === 'runs').map((r) => r.data as Run),
        records.filter((r) => r.collection === 'positions').map((r) => r.data as Chunk),
      ),
    [records],
  )
  const stop = () => {
    active.current?.stop()
    active.current = null
    show(undefined)
  }
  useEffect(
    () => () => {
      active.current?.stop()
      active.current = null
    },
    [],
  )
  async function run(g: Game, preset: Preset, prior?: Report, deepPly?: number) {
    if (
      active.current ||
      g.id === 'example' ||
      !g.moves.length ||
      !['1-0', '0-1', '1/2-1/2'].includes(g.result)
    )
      return
    const engine = new Engine()
    active.current = engine
    const now = new Date().toISOString()
    const decisions: Decision[] = prior ? [...prior.decisions] : []
    const job: Run = {
      id: prior?.id || crypto.randomUUID(),
      gameId: g.id,
      preset,
      engine: engineVersion,
      metric: METRIC_VERSION,
      progress: decisions.length,
      status: 'partial',
      started: prior?.started || now,
      at: now,
    }
    let saved = job.progress
    show(g.id)
    try {
      if (!prior) await write([row('runs', { ...job })])
      await engine.init()
      for (
        let ply = deepPly || job.progress + 1;
        ply <= g.moves.length && active.current === engine;
        ply++
      ) {
        const { lines, played } = await engine.compare(g, ply, deepPly ? 'Profunda' : preset)
        if (active.current !== engine) return
        const d = decide(g, ply, lines, played)
        decisions[ply - 1] = deepPly ? { ...decisions[ply - 1], deeper: d } : d
        const offset = Math.floor((ply - 1) / chunkSize) * chunkSize
        const chunk: Chunk = {
          id: job.id + '.' + offset,
          run: job.id,
          offset,
          items: decisions.slice(offset, offset + chunkSize),
        }
        job.at = deepPly && prior ? prior.at : new Date().toISOString()
        job.progress = decisions.length
        job.status = decisions.length === g.moves.length ? 'completed' : 'partial'
        await write([row('positions', chunk), row('runs', { ...job })])
        saved = job.progress
        if (deepPly) break
      }
    } catch (e) {
      if (active.current === engine) {
        const message = (e as Error).message
        report(message)
        if (!deepPly)
          await write([row('runs', { ...job, progress: saved, status: 'failed', message })]).catch(
            () => {},
          )
      }
    } finally {
      engine.stop()
      if (active.current === engine) {
        active.current = null
        show(undefined)
      }
    }
  }
  return { all, current, run, stop }
}
export function Presets({ value, onChange }: { value: Preset; onChange: (v: Preset) => void }) {
  return (
    <select
      aria-label="Qualidade da análise"
      value={value}
      onChange={(e) => onChange(e.target.value as Preset)}
    >
      {Object.entries(presets).map(([k, v]) => (
        <option key={k} value={k}>
          {k} · {v.ms} ms/busca
        </option>
      ))}
    </select>
  )
}
