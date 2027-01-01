'use client'
import { useState, useRef, useEffect, createContext, useContext } from 'react'
import { useAnalysis } from './analysis'
import type { Game } from '@/domain/game'
import { defaults, type Profile } from '@/domain/base'
import { identityId, isRegistered, type Identity } from '@/domain/profile'
export type User = { id: string; email: string | null; guest: boolean; conversionPending?: boolean }
type RecordData = { id: string }
type Row = { collection: string; id: string; data: RecordData }
export function row<T extends RecordData>(collection: string, data: T) {
  return { collection, id: data.id, data }
}
export async function api<T>(path: string, payload?: unknown): Promise<T> {
  const res = await fetch(
    '/api/' + path,
    payload
      ? {
          method: 'POST',
          body: JSON.stringify(payload),
          headers: { 'Content-Type': 'application/json' },
        }
      : { cache: 'no-store' },
  )
  const body = await res.json().catch(() => ({ error: 'Não foi possível obter resposta do servidor.' }))
  if (!res.ok || body.error) throw new Error(body.error || 'Falha na comunicação.')
  return body
}
export function go(path: string) {
  location.hash = path
}
export function useWorkspace() {
  const [records, set] = useState<Row[]>([]),
    [user, login] = useState<User>(),
    [path, navigate] = useState('today'),
    [error, report] = useState(''),
    [ready, setReady] = useState(false)
  const queue = useRef(Promise.resolve())
  useEffect(() => {
    const route = () => {
      navigate(location.hash.slice(1) || 'today')
      window.scrollTo(0, 0)
    }
    route()
    window.addEventListener('hashchange', route)
    let stale = false
    async function load() {
      const { user } = await api<{ user: User | null }>('auth')
      if (stale) return
      if (!user || !isRegistered(user)) {
        login(user ?? undefined)
        setReady(true)
        return
      }
      const all: Row[] = []
      let offset: number | null = 0
      do {
        const page: { owner: string; records: Row[]; nextOffset: number | null } = await api('data?offset=' + offset)
        if (stale) return
        if (page.owner !== user.id) throw new Error('A conta mudou. Atualize a página.')
        all.push(...page.records)
        offset = page.nextOffset
      } while (offset !== null)
      if (!stale) {
        set(all)
        login(user)
        setReady(true)
      }
    }
    load().catch((e) => report(e.message))
    return () => {
      stale = true
      window.removeEventListener('hashchange', route)
    }
  }, [])
  function list<T extends RecordData>(key: string) {
    return records.filter((r) => r.collection === key).map((r) => r.data as T)
  }
  const profile = list<Profile>('profiles').find(({ id }) => id === defaults.id) || defaults
  const identity = list<Identity>('profiles').find(({ id }) => id === identityId)
  const games = list<Game>('games').sort((a, b) =>
    (b.endedAt || b.playedOn || '').localeCompare(a.endedAt || a.playedOn || ''),
  )
  function write(upserts: Row[], deletes: Omit<Row, 'data'>[] = []) {
    const next = queue.current.then(async () => {
      await api('data', { owner: user?.id, upserts, deletes })
      const changed = new Set([...upserts, ...deletes].map((r) => r.collection + '/' + r.id))
      set((old) => [...upserts, ...old.filter((r) => !changed.has(r.collection + '/' + r.id))])
    })
    queue.current = next.catch((e) => report('Não foi possível salvar. ' + e.message))
    return next
  }
  function save<T extends RecordData>(collection: string, data: T) {
    return write([row(collection, data)])
  }
  function change(p: Partial<Profile>) {
    return save('profiles', { ...profile, ...p })
  }
  return {
    analysis: useAnalysis(records, write, report),
    user,
    ready,
    records,
    list,
    games,
    profile,
    identity,
    write,
    save,
    change,
    error,
    report,
    route: path.split('/').map((part) => {
      try {
        return decodeURIComponent(part)
      } catch {
        return ''
      }
    }),
  }
}
export const Context = createContext<ReturnType<typeof useWorkspace> | null>(null)
export const useApp = () => useContext(Context)!
