import { useEffect, useRef, useState, type DragEvent } from 'react'
import type { RecentRepo, RepoSession } from '../../../../shared/domain'
import { api, errorMessage } from '../../api'
import { formatRelative } from '../../lib/time'
import { AppMark } from '../../ui/AppMark'
import { Icon } from '../../ui/Icon'
import { RepoAvatar } from '../../ui/RepoAvatar'
import { useRecentRepos } from '../recent/useRecentRepos'
import './StartScreen.css'

const SHORTCUT_COUNT = 9

export function StartScreen({ onOpened }: { onOpened: (session: RepoSession) => void }) {
  const recent = useRecentRepos()
  const [error, setError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const dragDepth = useRef(0)

  const open = async (action: () => Promise<RepoSession | null>): Promise<void> => {
    setError(null)
    try {
      const session = await action()
      if (session) onOpened(session)
      else recent.reload() // opened (or focused) in another window
    } catch (e) {
      setError(errorMessage(e))
    }
  }
  const openPath = (path: string): Promise<void> => open(() => api.invoke('session:open-path', path))
  const openDialog = (): Promise<void> => open(() => api.invoke('session:open-dialog'))

  // ⌘1–⌘9 open recent repositories.
  const latestOpen = useRef(openPath)
  latestOpen.current = openPath
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (!event.metaKey || event.shiftKey || event.altKey) return
      const index = Number(event.key) - 1
      const repo = Number.isInteger(index) && index >= 0 ? recent.repos[index] : undefined
      if (repo) {
        event.preventDefault()
        void latestOpen.current(repo.root)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [recent.repos])

  const onDragEnter = (event: DragEvent): void => {
    if (!event.dataTransfer.types.includes('Files')) return
    dragDepth.current++
    setDragging(true)
  }
  const onDragLeave = (): void => {
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setDragging(false)
  }
  const onDrop = (event: DragEvent): void => {
    event.preventDefault()
    dragDepth.current = 0
    setDragging(false)
    const file = event.dataTransfer.files[0]
    if (file) void openPath(api.pathForFile(file))
  }

  return (
    <main
      className="start"
      onDragEnter={onDragEnter}
      onDragLeave={onDragLeave}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
    >
      <div className="start__drag-strip" />

      <section className="start__hero">
        <div className="start__hero-content">
        <AppMark size={88} />
        <h1 className="start__title">Easy Git Diff</h1>
        <p className="start__tagline">
          See everything a branch changes across all of its commits, laid out like a pull request.
        </p>

        <div className="start__actions">
          <button className="button button--hero" onClick={() => void openDialog()}>
            Open repository…
            <kbd>⌘O</kbd>
          </button>
          <p className="start__hint">or drop a repository folder anywhere on this window</p>
        </div>

        {error && (
          <p className="start__error" role="alert">
            {error}
          </p>
        )}
        </div>
      </section>

      <aside className="start__recent" aria-label="Recent repositories">
        <h2 className="start__recent-title">Recent repositories</h2>
        {recent.repos.length === 0 ? (
          <div className="start__empty">
            <Icon name="repo" size={20} />
            <p>Repositories you open will appear here, so you can jump back in with ⌘1–⌘9.</p>
          </div>
        ) : (
          <ul className="start__list">
            {recent.repos.map((repo, i) => (
              <RecentItem
                key={repo.root}
                repo={repo}
                shortcut={i < SHORTCUT_COUNT ? i + 1 : null}
                onOpen={() => void openPath(repo.root)}
                onForget={() => void recent.forget(repo.root)}
              />
            ))}
          </ul>
        )}
      </aside>

      {dragging && (
        <div className="start__drop" aria-hidden="true">
          <div className="start__drop-target">
            <Icon name="folder" size={28} />
            Drop to open repository
          </div>
        </div>
      )}
    </main>
  )
}

interface RecentItemProps {
  readonly repo: RecentRepo
  readonly shortcut: number | null
  readonly onOpen: () => void
  readonly onForget: () => void
}

function RecentItem({ repo, shortcut, onOpen, onForget }: RecentItemProps) {
  return (
    <li className="recent-item">
      <button className="recent-item__open" onClick={onOpen} title={repo.root}>
        <RepoAvatar name={repo.name} size={36} />
        <span className="recent-item__text">
          <span className="recent-item__line">
            <span className="recent-item__name">{repo.name}</span>
            {repo.branch && <span className="recent-item__branch">{repo.branch}</span>}
          </span>
          <span className="recent-item__path">
            <bdi>{repo.displayPath}</bdi>
          </span>
        </span>
        <span className="recent-item__meta">
          <span className="recent-item__time">{formatRelative(repo.openedAt)}</span>
          {shortcut !== null && <kbd className="recent-item__shortcut">⌘{shortcut}</kbd>}
        </span>
      </button>
      <button
        className="recent-item__forget"
        onClick={onForget}
        aria-label={`Remove ${repo.name} from recent repositories`}
        title="Remove from list"
      >
        <Icon name="close" size={12} />
      </button>
    </li>
  )
}
