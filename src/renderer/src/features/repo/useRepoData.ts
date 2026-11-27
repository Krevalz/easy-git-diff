import { useEffect, useMemo, useState } from 'react'
import type { DiffRequest, DiffResult, RefList } from '../../../../shared/domain'
import { api, errorMessage } from '../../api'

/** Increments whenever main reports the repository changed on disk. */
export function useRepoChangeTick(): number {
  const [tick, setTick] = useState(0)
  useEffect(() => api.on('repo:changed', () => setTick((t) => t + 1)), [])
  return tick
}

interface AsyncState<T> {
  readonly value: T | null
  readonly error: string | null
  readonly loading: boolean
}

/**
 * Runs `load` whenever `key` changes, keeping the previous value visible while
 * reloading (so refreshes don't flash) and ignoring stale responses.
 */
function useAsync<T>(key: string | null, load: () => Promise<T>): AsyncState<T> {
  const [state, setState] = useState<AsyncState<T>>({ value: null, error: null, loading: key !== null })

  useEffect(() => {
    if (key === null) return
    let current = true
    setState((s) => ({ ...s, loading: true }))
    load().then(
      (value) => current && setState({ value, error: null, loading: false }),
      (error: unknown) => current && setState({ value: null, error: errorMessage(error), loading: false }),
    )
    return () => {
      current = false
    }
    // `key` captures everything `load` depends on.
  }, [key])

  return state
}

export function useRefs(tick: number): AsyncState<RefList> {
  return useAsync(`refs:${tick}`, () => api.invoke('repo:refs'))
}

export function useDiff(request: DiffRequest | null, tick: number): AsyncState<DiffResult> {
  const key = useMemo(() => (request ? `${JSON.stringify(request)}:${tick}` : null), [request, tick])
  return useAsync(key, () => api.invoke('repo:diff', request!))
}
