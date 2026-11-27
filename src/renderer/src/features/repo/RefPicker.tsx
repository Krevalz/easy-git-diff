import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import type { RefInfo } from '../../../../shared/domain'
import { Icon } from '../../ui/Icon'

interface RefPickerProps {
  readonly label: string
  readonly value: string | null
  readonly refs: readonly RefInfo[]
  readonly currentBranch: string | null
  readonly onChange: (ref: string) => void
}

/** Searchable branch dropdown. */
export function RefPicker({ label, value, refs, currentBranch, onChange }: RefPickerProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [highlight, setHighlight] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)

  const options = useMemo(() => {
    const all: RefInfo[] = currentBranch === null ? [{ name: 'HEAD', kind: 'local' }, ...refs] : [...refs]
    const q = query.trim().toLowerCase()
    return q ? all.filter((r) => r.name.toLowerCase().includes(q)) : all
  }, [refs, currentBranch, query])

  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  const choose = (ref: RefInfo | undefined): void => {
    if (!ref) return
    onChange(ref.name)
    setOpen(false)
  }

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'ArrowDown') setHighlight((h) => Math.min(h + 1, options.length - 1))
    else if (event.key === 'ArrowUp') setHighlight((h) => Math.max(h - 1, 0))
    else if (event.key === 'Enter') choose(options[highlight])
    else if (event.key === 'Escape') setOpen(false)
    else return
    event.preventDefault()
    event.stopPropagation()
  }

  return (
    <div className="ref-picker" ref={rootRef}>
      <button
        className="ref-picker__button"
        onClick={() => {
          setQuery('')
          setHighlight(0)
          setOpen((o) => !o)
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="ref-picker__label">{label}</span>
        <span className="ref-picker__value">{value ?? '—'}</span>
        <Icon name="chevronDown" size={12} />
      </button>
      {open && (
        <div className="ref-picker__popover" onKeyDown={onKeyDown}>
          <div className="text-input-wrap">
            <Icon name="search" size={14} />
            <input
              className="text-input"
              autoFocus
              placeholder="Find a branch…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setHighlight(0)
              }}
            />
          </div>
          <ul className="ref-picker__list" role="listbox">
            {options.map((ref, i) => (
              <li key={ref.name}>
                <button
                  role="option"
                  aria-selected={ref.name === value}
                  className={`ref-picker__option ${i === highlight ? 'ref-picker__option--highlight' : ''}`}
                  onMouseEnter={() => setHighlight(i)}
                  onClick={() => choose(ref)}
                >
                  <span className="ref-picker__check">{ref.name === value && <Icon name="check" size={12} />}</span>
                  <span className="ref-picker__name">{ref.name}</span>
                  {ref.name === currentBranch && <span className="ref-picker__tag">current</span>}
                  {ref.kind === 'remote' && <span className="ref-picker__tag">remote</span>}
                </button>
              </li>
            ))}
            {options.length === 0 && <li className="ref-picker__empty">No matching branches</li>}
          </ul>
        </div>
      )}
    </div>
  )
}
