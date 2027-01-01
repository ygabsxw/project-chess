import type { Attempt, Exercise } from './training'
import type { Profile } from './base'

export function plan(pool: Exercise[], recent: Attempt[], profile: Profile, now: number) {
  const latest = new Map<string, Attempt>()
  for (const a of recent) if (!latest.has(a.exercise)) latest.set(a.exercise, a)
  const last = (id: string) => latest.get(id)
  const due = pool.filter((e) => Date.parse(last(e.id)?.due || '') <= now)
  const overdue = new Set(due)
  const level = ['Iniciante', 'Intermediário', 'Avançado'].indexOf(profile.level) + 1
  const patterns = new Map<string, number>()
  for (const task of pool) if (task.gameId) patterns.set(task.theme, 1 + (patterns.get(task.theme) || 0))
  const weight = (e: Exercise) =>
    (overdue.has(e) ? 100 : 0) +
    (e.gameId ? 12 : 0) +
    Math.min(patterns.get(e.theme) || 0, 5) +
    (profile.focus === e.theme ? 15 : 0) -
    Math.abs(e.difficulty - level) * 2
  const sorted = pool.filter((e) => !last(e.id) || overdue.has(e)).sort((a, b) => weight(b) - weight(a))
  const tasks: Exercise[] = []
  while (sorted.length && tasks.length < Math.floor(profile.minutes / 2)) {
    const previous = tasks.at(-1)
    const i = previous
      ? sorted.findIndex((e) => e.theme !== previous.theme && weight(e) >= weight(sorted[0]) - 6)
      : 0
    tasks.push(...sorted.splice(Math.max(0, i), 1))
  }
  return { tasks, due, last }
}
