import { useMemo, useState } from 'react'
import type { DiffRequest, RefList } from '../../../../shared/domain'

export interface Comparison {
  readonly base: string | null
  readonly compare: string | null
  readonly includeWorkingTree: boolean
  readonly ignoreWhitespace: boolean
  /** Uncommitted changes only make sense for the checked-out branch. */
  readonly canIncludeWorkingTree: boolean
  readonly request: DiffRequest | null
  setBase(ref: string): void
  setCompare(ref: string): void
  setIncludeWorkingTree(value: boolean): void
  setIgnoreWhitespace(value: boolean): void
}

/** The ref that represents "whatever is checked out". */
export function checkedOutRef(refs: RefList): string {
  return refs.currentBranch ?? 'HEAD'
}

/**
 * Which two refs to compare, plus diff options. Until the user picks one,
 * base follows the detected default and compare follows the checked-out
 * branch — so switching branches in a terminal updates the view.
 */
export function useComparison(refs: RefList | null): Comparison {
  const [pickedBase, setBase] = useState<string | null>(null)
  const [pickedCompare, setCompare] = useState<string | null>(null)
  const [includeWorkingTree, setIncludeWorkingTree] = useState(false)
  const [ignoreWhitespace, setIgnoreWhitespace] = useState(false)

  const known = useMemo(() => new Set(['HEAD', ...(refs?.refs.map((r) => r.name) ?? [])]), [refs])
  // Fall back to defaults if a picked branch disappears (deleted, renamed).
  const base = (pickedBase && known.has(pickedBase) ? pickedBase : refs?.defaultBase) ?? null
  const compare = (pickedCompare && known.has(pickedCompare) ? pickedCompare : refs && checkedOutRef(refs)) ?? null

  const canIncludeWorkingTree = refs !== null && compare === checkedOutRef(refs)
  const effectiveWorkingTree = includeWorkingTree && canIncludeWorkingTree

  const request = useMemo<DiffRequest | null>(
    () =>
      base && compare ? { base, compare, includeWorkingTree: effectiveWorkingTree, ignoreWhitespace } : null,
    [base, compare, effectiveWorkingTree, ignoreWhitespace],
  )

  return {
    base,
    compare,
    includeWorkingTree: effectiveWorkingTree,
    ignoreWhitespace,
    canIncludeWorkingTree,
    request,
    setBase,
    setCompare,
    setIncludeWorkingTree,
    setIgnoreWhitespace,
  }
}
