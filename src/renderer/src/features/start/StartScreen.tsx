import { useEffect, useState } from 'react'
import type { RepoSession } from '../../../../shared/domain'
import { api, errorMessage } from '../../api'
import { Icon } from '../../ui/Icon'
import './StartScreen.css'

export function StartScreen({ onOpened }: { onOpened: (session: RepoSession) => void }) {
  const [recent, setRecent] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void api.invoke('session:recent').then(setRecent)
  }, [])

  const open = async (action: () => Promise<RepoSession | null>): Promise<void> => {
    setError(null)
    try {
      const session = await action()
      if (session) onOpened(session)
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  return (
    <main className="start">
      <div className="start__panel">
        <h1 className="start__title">Easy Git Diff</h1>
        <p className="start__subtitle">Review a whole branch the way a pull request shows it.</p>

        <button className="button button--primary start__open" onClick={() => void open(() => api.invoke('session:open-dialog'))}>
          Open Repository… <kbd>⌘O</kbd>
        </button>

        {error && <p className="start__error">{error}</p>}

        {recent.length > 0 && (
          <section className="start__recent">
            <h2 className="start__recent-title">Recent</h2>
            <ul>
              {recent.map((path) => (
                <li key={path}>
                  <button className="start__recent-item" onClick={() => void open(() => api.invoke('session:open-path', path))}>
                    <Icon name="repo" />
                    <span className="start__recent-name">{path.split('/').pop()}</span>
                    <span className="start__recent-path">{path}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  )
}
