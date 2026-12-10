import type { DiffLine } from '../../../shared/domain'
import type { Row } from './rows'

/**
 * Word-level ("intraline") emphasis: which parts of a changed line differ
 * from the line it replaced. Pure presentation logic: no React, no IPC.
 */

/** A half-open character range `[start, end)` within a line's display text. */
export interface Range {
  readonly start: number
  readonly end: number
}

export interface WordDiff {
  readonly old: readonly Range[]
  readonly new: readonly Range[]
}

/** Changed ranges per diff line, keyed by the line object itself. */
export type Emphasis = ReadonlyMap<DiffLine, readonly Range[]>

/** Longer lines aren't word-diffed: minified code, data blobs. */
export const MAX_LINE_LENGTH = 1_000
/** Cap on the LCS table (old tokens × new tokens) after trimming common ends. */
const MAX_CELLS = 250_000
/** Below this share of unchanged text the lines are effectively rewritten: emphasis would just be noise. */
const MIN_SIMILARITY = 0.5

interface Word {
  readonly text: string
  readonly start: number
  readonly end: number
  readonly space: boolean
}

const WORD = /[\p{L}\p{N}_]+|\s+|[^\p{L}\p{N}_\s]/gu

/** Splits a line into words, whitespace runs and single punctuation characters. */
export function splitWords(text: string): Word[] {
  return [...text.matchAll(WORD)].map((match) => ({
    text: match[0],
    start: match.index,
    end: match.index + match[0].length,
    space: /^\s/.test(match[0]),
  }))
}

/**
 * Compares two versions of a line. Returns the changed ranges on each side, or
 * `null` when the lines are too different (or too long) to be worth emphasising.
 */
export function diffWords(oldText: string, newText: string): WordDiff | null {
  if (oldText === newText) return { old: [], new: [] }
  if (oldText.length > MAX_LINE_LENGTH || newText.length > MAX_LINE_LENGTH) return null

  const a = splitWords(oldText)
  const b = splitWords(newText)
  const keptA = new Array<boolean>(a.length).fill(false)
  const keptB = new Array<boolean>(b.length).fill(false)

  // Common prefix and suffix are cheap and shrink the LCS table.
  let head = 0
  while (head < a.length && head < b.length && a[head]!.text === b[head]!.text) {
    keptA[head] = keptB[head] = true
    head++
  }
  let tailA = a.length
  let tailB = b.length
  while (tailA > head && tailB > head && a[tailA - 1]!.text === b[tailB - 1]!.text) {
    keptA[--tailA] = keptB[--tailB] = true
  }
  if (!markCommon(a, b, head, tailA, head, tailB, keptA, keptB)) return null

  if (similarity(a, keptA, b, keptB) < MIN_SIMILARITY) return null
  slideRuns(a, keptA)
  slideRuns(b, keptB)
  return { old: changedRanges(a, keptA), new: changedRanges(b, keptB) }
}

/**
 * A run of changed words can often shift along the line without changing the
 * diff: in "`a` and `b`" → "`a` and `b` or `c`" the insertion could be
 * "` or `c" or " or `c`". Moves each run to where it lines up best with word
 * boundaries, as git's diff compaction does for lines.
 */
function slideRuns(words: readonly Word[], kept: boolean[]): void {
  let s = 0
  while (s < words.length) {
    if (kept[s]) {
      s++
      continue
    }
    let e = s
    while (e < words.length && !kept[e]) e++

    // Slide fully left, then try every position to the right.
    while (s > 0 && kept[s - 1] && words[s - 1]!.text === words[e - 1]!.text) {
      kept[--s] = false
      kept[--e] = true
    }
    let best = s
    let bestScore = boundaryScore(words, s, e)
    for (let shift = 1; e + shift - 1 < words.length; shift++) {
      const from = s + shift - 1
      const to = e + shift - 1
      if (!kept[to] || words[from]!.text !== words[to]!.text) break
      const score = boundaryScore(words, from + 1, to + 1)
      if (score > bestScore) {
        best = from + 1
        bestScore = score
      }
    }
    const length = e - s
    for (let k = s; k < e; k++) kept[k] = true
    for (let k = best; k < best + length; k++) kept[k] = false
    s = best + length
  }
}

/** How cleanly `words[s..e)` (ignoring edge whitespace) is separated from its neighbours. */
function boundaryScore(words: readonly Word[], s: number, e: number): number {
  let first = s
  let last = e - 1
  while (first < last && words[first]!.space) first++
  while (last > first && words[last]!.space) last--
  const before = words[first - 1]
  const after = words[last + 1]
  const separated = (before === undefined || before.space ? 1 : 0) + (after === undefined || after.space ? 1 : 0)
  return separated + (bracketsBalanced(words, first, last + 1) ? 1 : 0)
}

const CLOSERS: Record<string, string> = { ')': '(', ']': '[', '}': '{' }
const OPENERS = new Set(Object.values(CLOSERS))

/** Whether every bracket opened in `words[s..e)` is closed there, and vice versa. */
function bracketsBalanced(words: readonly Word[], s: number, e: number): boolean {
  const stack: string[] = []
  for (let i = s; i < e; i++) {
    const text = words[i]!.text
    if (OPENERS.has(text)) stack.push(text)
    else if (CLOSERS[text] !== undefined && stack.pop() !== CLOSERS[text]) return false
  }
  return stack.length === 0
}

/** Marks the longest common subsequence of `a[a0..a1)` and `b[b0..b1)` as kept. */
function markCommon(
  a: readonly Word[],
  b: readonly Word[],
  a0: number,
  a1: number,
  b0: number,
  b1: number,
  keptA: boolean[],
  keptB: boolean[],
): boolean {
  const n = a1 - a0
  const m = b1 - b0
  if (n === 0 || m === 0) return true
  if (n * m > MAX_CELLS) return false

  // lengths[i][j] = LCS of a[a0+i..a1) and b[b0+j..b1), filled from the end.
  const width = m + 1
  const lengths = new Uint32Array((n + 1) * width)
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lengths[i * width + j] =
        a[a0 + i]!.text === b[b0 + j]!.text
          ? lengths[(i + 1) * width + j + 1]! + 1
          : Math.max(lengths[(i + 1) * width + j]!, lengths[i * width + j + 1]!)
    }
  }
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[a0 + i]!.text === b[b0 + j]!.text) {
      keptA[a0 + i] = keptB[b0 + j] = true
      i++
      j++
    } else if (lengths[(i + 1) * width + j]! >= lengths[i * width + j + 1]!) i++
    else j++
  }
  return true
}

/** Share of non-whitespace characters left unchanged, across both sides. */
function similarity(a: readonly Word[], keptA: readonly boolean[], b: readonly Word[], keptB: readonly boolean[]): number {
  const count = (words: readonly Word[], kept: readonly boolean[]) => {
    let total = 0
    let same = 0
    words.forEach((word, i) => {
      if (word.space) return
      total += word.text.length
      if (kept[i]) same += word.text.length
    })
    return { total, same }
  }
  const x = count(a, keptA)
  const y = count(b, keptB)
  const total = x.total + y.total
  return total === 0 ? 1 : (x.same + y.same) / total
}

/**
 * Collapses changed words into ranges. Changes separated only by whitespace
 * merge into one range, and whitespace never starts or ends a range unless it
 * is the whole change.
 */
function changedRanges(words: readonly Word[], kept: readonly boolean[]): Range[] {
  const ranges: { start: number; end: number }[] = []
  // End of the unchanged whitespace directly after the last range, if any.
  let bridge: number | null = null
  words.forEach((word, i) => {
    const last = ranges.at(-1)
    const touches = last !== undefined && (last.end === word.start || bridge === word.start)
    if (kept[i]) {
      bridge = word.space && touches ? word.end : null
      return
    }
    if (touches) last.end = word.end
    else ranges.push({ start: word.start, end: word.end })
    bridge = null
  })
  return ranges.map((range) => trimSpace(words, range))
}

function trimSpace(words: readonly Word[], range: Range): Range {
  const inside = words.filter((word) => word.start >= range.start && word.end <= range.end)
  const first = inside.find((word) => !word.space)
  const last = inside.findLast((word) => !word.space)
  return first && last ? { start: first.start, end: last.end } : range
}

/**
 * Pairs each run of deletions with the additions that follow it (first with
 * first, second with second — as the split view lays them out) and word-diffs
 * each pair. Lines without a counterpart get no emphasis.
 */
export function computeEmphasis(rows: readonly Row[], textOf: (line: DiffLine) => string): Emphasis {
  const emphasis = new Map<DiffLine, readonly Range[]>()
  let i = 0
  while (i < rows.length) {
    const dels: DiffLine[] = []
    const adds: DiffLine[] = []
    while (i < rows.length && lineKind(rows[i]) === 'del') dels.push((rows[i++] as { line: DiffLine }).line)
    while (i < rows.length && lineKind(rows[i]) === 'add') adds.push((rows[i++] as { line: DiffLine }).line)
    if (dels.length === 0 && adds.length === 0) {
      i++
      continue
    }
    for (let k = 0; k < Math.min(dels.length, adds.length); k++) {
      const result = diffWords(textOf(dels[k]!), textOf(adds[k]!))
      if (!result) continue
      if (result.old.length) emphasis.set(dels[k]!, result.old)
      if (result.new.length) emphasis.set(adds[k]!, result.new)
    }
  }
  return emphasis
}

function lineKind(row: Row | undefined): DiffLine['kind'] | null {
  return row?.type === 'line' ? row.line.kind : null
}

export interface Segment {
  readonly content: string
  readonly color?: string | undefined
  readonly changed: boolean
}

/**
 * Cuts syntax tokens at range boundaries so changed text can be wrapped
 * without losing its colour. Falls back to unmarked tokens if the tokens
 * don't add up to the text the ranges were computed on.
 */
export function splitByRanges(
  tokens: readonly { content: string; color?: string | undefined }[],
  ranges: readonly Range[],
  textLength: number,
): Segment[] {
  const plain = tokens.map((token) => ({ content: token.content, color: token.color, changed: false }))
  if (ranges.length === 0) return plain
  if (tokens.reduce((sum, token) => sum + token.content.length, 0) !== textLength) return plain

  const segments: Segment[] = []
  let offset = 0
  let r = 0
  for (const token of tokens) {
    const tokenEnd = offset + token.content.length
    let cursor = offset
    while (cursor < tokenEnd) {
      while (r < ranges.length && ranges[r]!.end <= cursor) r++
      const range = ranges[r]
      const inRange = range !== undefined && range.start <= cursor
      const stop = Math.min(tokenEnd, range === undefined ? tokenEnd : inRange ? range.end : range.start)
      segments.push({ content: token.content.slice(cursor - offset, stop - offset), color: token.color, changed: inRange })
      cursor = stop
    }
    offset = tokenEnd
  }
  return segments
}
