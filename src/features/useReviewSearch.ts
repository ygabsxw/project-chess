import { useEffect, useEffectEvent, useState } from 'react'
import { Engine } from '@/domain/engine'

type Outcome<T> = { key: string; attempt: number } & (
  { value: T; error?: never } | { value?: never; error: string }
)

export function useReviewSearch<T>(key: string | undefined, search: (engine: Engine) => Promise<T>) {
  const [outcome, setOutcome] = useState<Outcome<T>>()
  const [attempt, setAttempt] = useState(0)
  const getSearch = useEffectEvent(() => search)

  useEffect(() => {
    if (key === undefined) return
    const run = getSearch()
    let active = true
    let engine: Engine | undefined
    async function analyze(searchKey: string) {
      try {
        engine = new Engine()
        await engine.init()
        if (!active) return
        const value = await run(engine)
        if (active) setOutcome({ key: searchKey, attempt, value })
      } catch (error) {
        if (active) setOutcome({ key: searchKey, attempt, error: (error as Error).message })
      } finally {
        engine?.stop()
        engine = undefined
      }
    }
    const timer = setTimeout(() => { void analyze(key) }, 100)
    return () => {
      active = false
      clearTimeout(timer)
      engine?.stop()
    }
  }, [key, attempt])

  const result = outcome?.key === key && outcome?.attempt === attempt ? outcome : undefined
  return {
    value: result?.value,
    error: result?.error,
    busy: key !== undefined && !result,
    retry: () => setAttempt((number) => number + 1),
  }
}
