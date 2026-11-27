import { useCallback, useMemo, useState } from 'react'
import type { FileDiff, Revision } from '../../../../shared/domain'
import { api, errorMessage } from '../../api'
import { expandGap, type Expansions, type GapDirection } from '../../lib/rows'

/** Per-file context expansion, keyed to a fingerprint so stale state is dropped. */
interface FileContext {
  readonly fingerprint: string
  readonly lines: readonly string[] | null
  readonly expansions: Expansions
}

export interface ReviewState {
  isViewed(file: FileDiff): boolean
  isCollapsed(file: FileDiff): boolean
  toggleViewed(file: FileDiff): boolean
  toggleCollapsed(file: FileDiff): void
  viewedCount(files: readonly FileDiff[]): number
  contextFor(file: FileDiff): { lines: readonly string[] | null; expansions: Expansions }
  expand(file: FileDiff, gapIndex: number, gapLength: number | null, direction: GapDirection): Promise<void>
  expandError: string | null
}

const NO_EXPANSIONS: Expansions = new Map()

/**
 * Session-only review state: which files are viewed, which are collapsed, and
 * revealed context. Lives above the virtualized list so it survives scrolling.
 *
 * "Viewed" stores the fingerprint the file had when marked, so a file that
 * changes afterwards automatically becomes unviewed again.
 */
export function useReviewState(newRevision: Revision | null): ReviewState {
  const [viewed, setViewed] = useState<ReadonlyMap<string, string>>(new Map())
  const [collapseOverrides, setCollapseOverrides] = useState<ReadonlyMap<string, boolean>>(new Map())
  const [contexts, setContexts] = useState<ReadonlyMap<string, FileContext>>(new Map())
  const [expandError, setExpandError] = useState<string | null>(null)

  const isViewed = useCallback((file: FileDiff) => viewed.get(file.id) === file.fingerprint, [viewed])

  const isCollapsed = useCallback(
    (file: FileDiff) => collapseOverrides.get(file.id) ?? (isViewed(file) || file.collapseReason !== null),
    [collapseOverrides, isViewed],
  )

  const toggleViewed = useCallback(
    (file: FileDiff): boolean => {
      const nowViewed = !isViewed(file)
      setViewed((prev) => {
        const next = new Map(prev)
        if (nowViewed) next.set(file.id, file.fingerprint)
        else next.delete(file.id)
        return next
      })
      // Viewing collapses, un-viewing expands: drop any manual override.
      setCollapseOverrides((prev) => withoutKey(prev, file.id))
      return nowViewed
    },
    [isViewed],
  )

  const toggleCollapsed = useCallback(
    (file: FileDiff) => setCollapseOverrides((prev) => new Map(prev).set(file.id, !isCollapsed(file))),
    [isCollapsed],
  )

  const viewedCount = useCallback((files: readonly FileDiff[]) => files.filter(isViewed).length, [isViewed])

  const contextFor = useCallback(
    (file: FileDiff) => {
      const ctx = contexts.get(file.id)
      return ctx && ctx.fingerprint === file.fingerprint
        ? { lines: ctx.lines, expansions: ctx.expansions }
        : { lines: null, expansions: NO_EXPANSIONS }
    },
    [contexts],
  )

  const expand = useCallback(
    async (file: FileDiff, gapIndex: number, gapLength: number | null, direction: GapDirection) => {
      if (!newRevision || !file.newPath) return
      setExpandError(null)
      let lines = contextFor(file).lines
      if (!lines) {
        try {
          lines = (await api.invoke('repo:file-lines', { revision: newRevision, path: file.newPath })) ?? []
        } catch (error) {
          setExpandError(errorMessage(error))
          return
        }
      }
      const loaded = lines
      setContexts((prev) => {
        const existing = prev.get(file.id)
        const expansions = new Map(existing?.fingerprint === file.fingerprint ? existing.expansions : NO_EXPANSIONS)
        expansions.set(gapIndex, expandGap(expansions.get(gapIndex), direction, gapLength))
        return new Map(prev).set(file.id, { fingerprint: file.fingerprint, lines: loaded, expansions })
      })
    },
    [contextFor, newRevision],
  )

  return useMemo(
    () => ({ isViewed, isCollapsed, toggleViewed, toggleCollapsed, viewedCount, contextFor, expand, expandError }),
    [isViewed, isCollapsed, toggleViewed, toggleCollapsed, viewedCount, contextFor, expand, expandError],
  )
}

function withoutKey<V>(map: ReadonlyMap<string, V>, key: string): ReadonlyMap<string, V> {
  if (!map.has(key)) return map
  const next = new Map(map)
  next.delete(key)
  return next
}
