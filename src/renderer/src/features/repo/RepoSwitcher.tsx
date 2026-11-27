import { useEffect, useRef, useState } from 'react'
import type { RepoSession } from '../../../../shared/domain'
import { api } from '../../api'
import { Icon } from '../../ui/Icon'
import { RepoAvatar } from '../../ui/RepoAvatar'
import { useRecentRepos } from '../recent/useRecentRepos'

/**
 * Title-bar control showing the open repository. Opening another repository
 * focuses or creates its own window (one window per repository).
 */
export function RepoSwitcher({ session }: { session: RepoSession }) {
  const [open, setOpen] = useState(false)
  const recent = useRecentRepos()
  const rootRef = useRef<HTMLDivElement>(null)
  const others = recent.repos.filter((repo) => repo.root !== session.root).slice(0, 8)

  useEffect(() => {
    if (!open) return
    recent.reload()
    const onMouseDown = (event: MouseEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onMouseDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onMouseDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, recent.reload])

  const run = (action: () => Promise<unknown>): void => {
    setOpen(false)
    void action().catch(() => undefined)
  }

  return (
    <div className="repo-switcher" ref={rootRef}>
      <button
        className="repo-switcher__button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        title={session.root}
      >
        <RepoAvatar name={session.name} size={22} />
        <span className="repo-switcher__name">{session.name}</span>
        <Icon name="chevronDown" size={12} />
      </button>
      {open && (
        <div className="menu repo-switcher__menu" role="menu">
          <div className="menu__current">
            <RepoAvatar name={session.name} size={32} />
            <span className="menu__current-text">
              <span className="menu__current-name">{session.name}</span>
              <span className="menu__current-path">
                <bdi>{session.root}</bdi>
              </span>
            </span>
          </div>
          {others.length > 0 && (
            <>
              <div className="menu__separator" />
              <div className="menu__heading">Switch to</div>
              {others.map((repo) => (
                <button
                  key={repo.root}
                  role="menuitem"
                  className="menu__item"
                  onClick={() => run(() => api.invoke('session:open-path', repo.root))}
                  title={repo.root}
                >
                  <RepoAvatar name={repo.name} size={20} />
                  <span className="menu__item-label">{repo.name}</span>
                  {repo.branch && <span className="menu__item-detail">{repo.branch}</span>}
                </button>
              ))}
            </>
          )}
          <div className="menu__separator" />
          <button role="menuitem" className="menu__item" onClick={() => run(() => api.invoke('session:open-dialog'))}>
            <span className="menu__item-icon">
              <Icon name="folder" size={14} />
            </span>
            <span className="menu__item-label">Open repository…</span>
            <kbd>⌘O</kbd>
          </button>
        </div>
      )}
    </div>
  )
}
