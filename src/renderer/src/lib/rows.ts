import type { DiffLine, Hunk } from '../../../shared/domain'

/**
 * Turns hunks (+ optionally revealed context) into flat display rows.
 * Pure presentation logic: no React, no IPC.
 */

/** Lines revealed from each end of a gap. */
export interface GapExpansion {
  readonly fromTop: number
  readonly fromBottom: number
}

export type Expansions = ReadonlyMap<number, GapExpansion>

/** Unchanged lines between hunks. Gap `i` precedes hunk `i`; gap `hunks.length` trails the last hunk. */
export interface Gap {
  readonly index: number
  readonly newFrom: number
  readonly oldFrom: number
  /** `null` when the file length isn't known yet (trailing gap only). */
  readonly length: number | null
}

export type GapDirection = 'up' | 'down' | 'all'

export interface GapRow {
  readonly type: 'gap'
  readonly gap: Gap
  /** Lines still hidden (`null` = unknown). */
  readonly hidden: number | null
  readonly directions: readonly GapDirection[]
  /** Header of the hunk following this gap, if any. */
  readonly hunk: Hunk | null
}

export interface LineRow {
  readonly type: 'line'
  readonly line: DiffLine
  /** First row of a hunk — used as a navigation anchor. */
  readonly hunkStart: boolean
}

export type Row = GapRow | LineRow

export const EXPAND_STEP = 20

const newAfter = (h: Hunk): number => (h.newLines === 0 ? h.newStart + 1 : h.newStart + h.newLines)
const oldAfter = (h: Hunk): number => (h.oldLines === 0 ? h.oldStart + 1 : h.oldStart + h.oldLines)
const newBefore = (h: Hunk): number => (h.newLines === 0 ? h.newStart : h.newStart - 1)

export function computeGaps(hunks: readonly Hunk[], totalNewLines: number | null): Gap[] {
  const gaps: Gap[] = []
  hunks.forEach((hunk, i) => {
    const prev = hunks[i - 1]
    const newFrom = prev ? newAfter(prev) : 1
    const oldFrom = prev ? oldAfter(prev) : 1
    gaps.push({ index: i, newFrom, oldFrom, length: Math.max(0, newBefore(hunk) - newFrom + 1) })
  })
  const last = hunks.at(-1)
  if (last) {
    const newFrom = newAfter(last)
    gaps.push({
      index: hunks.length,
      newFrom,
      oldFrom: oldAfter(last),
      length: totalNewLines === null ? null : Math.max(0, totalNewLines - newFrom + 1),
    })
  }
  return gaps
}

export interface BuildRowsOptions {
  readonly hunks: readonly Hunk[]
  readonly expansions: Expansions
  /** New-side file contents, once loaded. Needed to reveal context. */
  readonly fileLines: readonly string[] | null
  /** Whether context can be expanded at all (false for added/deleted files). */
  readonly expandable: boolean
}

export function buildRows({ hunks, expansions, fileLines, expandable }: BuildRowsOptions): Row[] {
  const gaps = computeGaps(hunks, fileLines?.length ?? null)
  const rows: Row[] = []

  gaps.forEach((gap, i) => {
    const hunk = hunks[i] ?? null
    if (expandable) rows.push(...gapRows(gap, hunk, i === 0, expansions.get(gap.index), fileLines))
    else if (hunk) rows.push({ type: 'gap', gap, hidden: 0, directions: [], hunk })

    hunk?.lines.forEach((line, lineIndex) => rows.push({ type: 'line', line, hunkStart: lineIndex === 0 }))
  })
  return rows
}

function gapRows(
  gap: Gap,
  hunk: Hunk | null,
  isFirst: boolean,
  expansion: GapExpansion | undefined,
  fileLines: readonly string[] | null,
): Row[] {
  const isTrailing = hunk === null
  if (gap.length === 0) return hunk ? [{ type: 'gap', gap, hidden: 0, directions: [], hunk }] : []

  const total = gap.length
  const top = fileLines ? Math.min(expansion?.fromTop ?? 0, total ?? Infinity) : 0
  const bottom = fileLines && total !== null ? Math.min(expansion?.fromBottom ?? 0, total - top) : 0
  const hidden = total === null ? null : total - top - bottom

  const rows: Row[] = []
  for (let k = 0; k < top; k++) rows.push(contextRow(gap, k, fileLines!))

  if (hidden === null || hidden > 0) {
    const directions: GapDirection[] =
      hidden !== null && hidden <= EXPAND_STEP ? ['all'] : isTrailing ? ['down'] : isFirst ? ['up'] : ['down', 'up']
    rows.push({ type: 'gap', gap, hidden, directions, hunk })
  } else if (hunk) {
    // Fully revealed: keep a header row so the hunk boundary stays visible.
    rows.push({ type: 'gap', gap, hidden: 0, directions: [], hunk })
  }

  if (total !== null) for (let k = total - bottom; k < total; k++) rows.push(contextRow(gap, k, fileLines!))
  return rows
}

function contextRow(gap: Gap, offset: number, fileLines: readonly string[]): LineRow {
  const newLine = gap.newFrom + offset
  return {
    type: 'line',
    hunkStart: false,
    line: { kind: 'context', oldLine: gap.oldFrom + offset, newLine, text: fileLines[newLine - 1] ?? '', noNewline: false },
  }
}

/** Applies an expand action to a gap's current expansion. */
export function expandGap(current: GapExpansion | undefined, direction: GapDirection, gapLength: number | null): GapExpansion {
  const base = current ?? { fromTop: 0, fromBottom: 0 }
  switch (direction) {
    case 'down':
      return { ...base, fromTop: base.fromTop + EXPAND_STEP }
    case 'up':
      return { ...base, fromBottom: base.fromBottom + EXPAND_STEP }
    case 'all':
      return { fromTop: gapLength ?? Number.MAX_SAFE_INTEGER, fromBottom: 0 }
  }
}

// --- Split view ---

export interface SplitLineRow {
  readonly type: 'split'
  readonly left: DiffLine | null
  readonly right: DiffLine | null
  readonly hunkStart: boolean
}

export type SplitRow = GapRow | SplitLineRow

/** Pairs runs of deletions with the additions that follow them. */
export function toSplitRows(rows: readonly Row[]): SplitRow[] {
  const out: SplitRow[] = []
  let i = 0
  while (i < rows.length) {
    const row = rows[i]!
    if (row.type === 'gap') {
      out.push(row)
      i++
      continue
    }
    if (row.line.kind === 'context') {
      out.push({ type: 'split', left: row.line, right: row.line, hunkStart: row.hunkStart })
      i++
      continue
    }

    const dels: LineRow[] = []
    const adds: LineRow[] = []
    while (i < rows.length && isLine(rows[i], 'del')) dels.push(rows[i++] as LineRow)
    while (i < rows.length && isLine(rows[i], 'add')) adds.push(rows[i++] as LineRow)
    const count = Math.max(dels.length, adds.length)
    for (let k = 0; k < count; k++) {
      out.push({
        type: 'split',
        left: dels[k]?.line ?? null,
        right: adds[k]?.line ?? null,
        hunkStart: k === 0 && (dels[0]?.hunkStart ?? adds[0]?.hunkStart ?? false),
      })
    }
  }
  return out
}

function isLine(row: Row | undefined, kind: DiffLine['kind']): boolean {
  return row?.type === 'line' && row.line.kind === kind
}
