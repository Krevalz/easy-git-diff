import { useEffect, useState } from 'react'
import type { RepoSession } from '../../shared/domain'
import { api } from './api'
import { RepoView } from './features/repo/RepoView'
import { StartScreen } from './features/start/StartScreen'
import { useWindowChrome } from './ui/useWindowChrome'

export function App() {
  // `undefined` = still asking main which repo this window shows.
  useWindowChrome()
  const [session, setSession] = useState<RepoSession | null | undefined>(undefined)

  useEffect(() => {
    void api.invoke('session:get').then(setSession)
  }, [])

  useEffect(() => {
    document.title = session?.name ?? 'Easy Git Diff'
  }, [session])

  if (session === undefined) return null
  if (session === null) return <StartScreen onOpened={setSession} />
  return <RepoView session={session} />
}
