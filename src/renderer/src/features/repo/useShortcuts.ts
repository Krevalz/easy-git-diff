import { useEffect, useRef } from 'react'

export interface ShortcutHandlers {
  nextFile(): void
  prevFile(): void
  nextHunk(): void
  prevHunk(): void
  toggleViewed(): void
  copyPath(): void
  quickOpen(): void
}

/**
 * Global review shortcuts: j/k files, n/p hunks, v viewed, y copy path, ⌘P quick open.
 * Single-key shortcuts are ignored while typing in a field.
 */
export function useShortcuts(handlers: ShortcutHandlers, enabled: boolean): void {
  const latest = useRef(handlers)
  latest.current = handlers

  useEffect(() => {
    if (!enabled) return
    const onKeyDown = (event: KeyboardEvent): void => {
      const h = latest.current
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'p') {
        event.preventDefault()
        h.quickOpen()
        return
      }
      if (event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target)) return

      const action = { j: h.nextFile, k: h.prevFile, n: h.nextHunk, p: h.prevHunk, v: h.toggleViewed, y: h.copyPath }[event.key]
      if (action) {
        event.preventDefault()
        action()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [enabled])
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
}
