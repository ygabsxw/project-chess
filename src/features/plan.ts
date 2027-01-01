import { lessons } from '@/domain/lessons'
import { repertoireTasks, type RepertoireLine } from '@/domain/repertoire'
import { plan } from '@/domain/planner'
import { studyTasks, type Study } from '@/domain/study'
import { basic } from '@/domain/base'
import { candidates, scheduledPositions, type Attempt, type Exercise } from '@/domain/training'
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
  const personal = scheduledPositions(
    games,
    candidates(games, analysis.all),
    list<Exercise>('exercises'),
    recent,
  )
  const pool = [
    ...personal,
    ...repertoireTasks(list<RepertoireLine>('lines')),
    ...studyTasks(list<Study>('studies')),
    starter,
    ...lessons,
  ]
  const { tasks, due, last } = plan(pool, recent, profile, Date.now())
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
