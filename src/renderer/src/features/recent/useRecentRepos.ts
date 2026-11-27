import { useCallback, useEffect, useState } from 'react'
import type { RecentRepo } from '../../../../shared/domain'
import { api } from '../../api'

export interface RecentRepos {
  readonly repos: readonly RecentRepo[]
  forget(root: string): Promise<void>
  reload(): void
}

export function useRecentRepos(): RecentRepos {
  const [repos, setRepos] = useState<readonly RecentRepo[]>([])
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let current = true
    void api.invoke('session:recent').then((list) => current && setRepos(list))
    return () => {
      current = false
    }
  }, [version])

  const reload = useCallback(() => setVersion((v) => v + 1), [])
  const forget = useCallback(
    async (root: string) => {
      setRepos((list) => list.filter((repo) => repo.root !== root))
      await api.invoke('session:forget-recent', root)
      reload()
    },
    [reload],
  )

  return { repos, forget, reload }
}
