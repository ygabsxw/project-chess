import { basic } from '@/domain/base'
import { candidates, type Attempt, type Exercise } from '@/domain/training'
import { useApp, go } from './store'

export type Session = {
  id: string
  tasks: Exercise[]
  index: number
  started: string
  ended?: string
  reflection?: string
  retries: string[]
  skipped: number
  feedback?: { trial: Attempt; line: string[] }
}
export const starter: Exercise = {
  ...basic,
  lines: [[basic.solution]],
  difficulty: 1,
  theme: 'Tática',
  explanation: 'A torre domina a oitava fileira. Os três peões bloqueiam a fuga do rei.',
}
export function usePlan() {
  const { games, analysis, list, profile, save } = useApp()
  const recent = list<Attempt>('attempts').sort((a, b) => b.at.localeCompare(a.at))
  const sessions = list<Session>('sessions').sort((a, b) => b.started.localeCompare(a.started))
  const active = sessions.find((s) => !s.ended)
  const personal = candidates(games, analysis.all)
  const pool = [...personal, starter]
  const last = (id: string) => recent.find((a) => a.exercise === id)
  const due = pool.filter((e) => {
    const a = last(e.id)
    return a?.due && Date.parse(a.due) <= Date.now()
  })
  const weight = (e: Exercise) => {
    const a = last(e.id)
    const repeated = personal.filter((p) => p.theme === e.theme).length
    const level = ['Iniciante', 'Intermediário', 'Avançado'].indexOf(profile.level) + 1
    return (
      (due.includes(e) ? 100 : 0) +
      (a ? 0 : 20) +
      (e.gameId ? 12 : 0) +
      Math.min(repeated, 5) +
      (profile.focus === e.theme ? 15 : 0) -
      Math.abs(e.difficulty - level) * 2
    )
  }
  const sorted = pool.filter((e) => !last(e.id) || due.includes(e)).sort((a, b) => weight(b) - weight(a))
  const tasks = sorted.slice(0, Math.max(1, Math.floor(profile.minutes / 2)))
  async function start(items: Exercise[] = tasks) {
    if (!items.length) return go('learn')
    const session: Session = {
      id: crypto.randomUUID(),
      tasks: items,
      index: 0,
      started: new Date().toISOString(),
      retries: [],
      skipped: 0,
    }
    await save('sessions', session)
    go('train/' + session.id)
  }
  return { sessions, active, recent, personal, pool, tasks, due, last, start }
}
