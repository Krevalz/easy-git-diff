import { useMemo, useState, type KeyboardEvent } from 'react'
import type { FileDiff } from '../../../../shared/domain'
import { fuzzyFilter } from '../../lib/fuzzy'
import { Icon } from '../../ui/Icon'
import { StatusBadge } from '../../ui/StatusBadge'
import './QuickOpen.css'

interface QuickOpenProps {
  readonly files: readonly FileDiff[]
  readonly onSelect: (id: string) => void
  readonly onClose: () => void
}

/** ⌘P palette: fuzzy-find a changed file and jump to it. */
export function QuickOpen({ files, onSelect, onClose }: QuickOpenProps) {
  const [query, setQuery] = useState('')
  const [highlight, setHighlight] = useState(0)
  const matches = useMemo(() => fuzzyFilter(query, files, (f) => f.id), [query, files])

  const choose = (file: FileDiff | undefined): void => {
    if (!file) return
    onSelect(file.id)
    onClose()
  }

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'ArrowDown') setHighlight((h) => Math.min(h + 1, matches.length - 1))
    else if (event.key === 'ArrowUp') setHighlight((h) => Math.max(h - 1, 0))
    else if (event.key === 'Enter') choose(matches[highlight])
    else if (event.key === 'Escape') onClose()
    else return
    event.preventDefault()
    event.stopPropagation()
  }

  return (
    <div className="quick-open" onMouseDown={onClose}>
      <div className="quick-open__panel" onMouseDown={(e) => e.stopPropagation()} onKeyDown={onKeyDown}>
        <div className="text-input-wrap">
          <Icon name="search" size={14} />
          <input
            className="text-input quick-open__input"
            autoFocus
            placeholder="Go to file…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setHighlight(0)
            }}
          />
        </div>
        <ul className="quick-open__list">
          {matches.map((file, i) => {
            const slash = file.id.lastIndexOf('/')
            return (
              <li key={file.id}>
                <button
                  className={`quick-open__item ${i === highlight ? 'quick-open__item--highlight' : ''}`}
                  onMouseEnter={() => setHighlight(i)}
                  onClick={() => choose(file)}
                >
                  <StatusBadge status={file.status} />
                  <span className="quick-open__name">{file.id.slice(slash + 1)}</span>
                  <span className="quick-open__dir">{file.id.slice(0, Math.max(slash, 0))}</span>
                </button>
              </li>
            )
          })}
          {matches.length === 0 && <li className="quick-open__empty">No matching files</li>}
        </ul>
      </div>
    </div>
  )
}
