import { describe, expect, it } from 'vitest'
import type { DiffLine } from '../../../shared/domain'
import type { Row } from './rows'
import { computeEmphasis, diffWords, MAX_LINE_LENGTH, splitByRanges, splitWords, type Range } from './wordDiff'

/** The text each range covers, for readable assertions. */
const covered = (text: string, ranges: readonly Range[]) => ranges.map((r) => text.slice(r.start, r.end))

describe('splitWords', () => {
  it('splits words, whitespace runs and single punctuation', () => {
    expect(splitWords('foo(bar,  baz_1)').map((w) => w.text)).toEqual(['foo', '(', 'bar', ',', '  ', 'baz_1', ')'])
  })

  it('treats non-ASCII letters as word characters', () => {
    expect(splitWords('café größe').map((w) => w.text)).toEqual(['café', ' ', 'größe'])
  })
})

describe('diffWords', () => {
  it('marks a single changed word on both sides', () => {
    const oldText = 'const limit = 10'
    const newText = 'const limit = 20'
    const result = diffWords(oldText, newText)!
    expect(covered(oldText, result.old)).toEqual(['10'])
    expect(covered(newText, result.new)).toEqual(['20'])
  })

  it('marks an insertion only on the new side', () => {
    const oldText = 'z.number().positive().optional()'
    const newText = 'z.number().positive().max(100).optional()'
    const result = diffWords(oldText, newText)!
    expect(result.old).toEqual([])
    expect(covered(newText, result.new)).toEqual(['.max(100)'])
  })

  it('merges changes separated only by whitespace, without edge whitespace', () => {
    const oldText = '    return findTrails(query)'
    const newText = '    const results = await findTrails(query)'
    const result = diffWords(oldText, newText)!
    expect(covered(oldText, result.old)).toEqual(['return'])
    expect(covered(newText, result.new)).toEqual(['const results = await'])
  })

  it('handles the README sentence from a real diff', () => {
    const oldText = 'The routes are `a`, `b` and `uk-tax-strategy`, all under `src/`.'
    const newText = 'The routes are `a`, `b`, `uk-tax-strategy` and `business/terms`, all under `src/`.'
    const result = diffWords(oldText, newText)!
    expect(covered(oldText, result.old)).toEqual(['and'])
    expect(covered(newText, result.new)).toEqual([',', 'and `business/terms`'])
  })

  it('returns no ranges for identical lines', () => {
    expect(diffWords('same', 'same')).toEqual({ old: [], new: [] })
  })

  it('gives up when the lines are mostly rewritten', () => {
    expect(diffWords('import { a } from "x"', 'export default function render() {}')).toBeNull()
  })

  it('gives up on very long lines', () => {
    const long = 'x '.repeat(MAX_LINE_LENGTH)
    expect(diffWords(long, `${long}y`)).toBeNull()
  })

  it('marks a whitespace-only change', () => {
    const result = diffWords('a b', 'a  b')!
    expect(covered('a b', result.old)).toEqual([' '])
    expect(covered('a  b', result.new)).toEqual(['  '])
  })
})

describe('computeEmphasis', () => {
  const line = (kind: DiffLine['kind'], text: string, n: number): DiffLine => ({
    kind,
    oldLine: kind === 'add' ? null : n,
    newLine: kind === 'del' ? null : n,
    text,
    noNewline: false,
  })
  const row = (l: DiffLine): Row => ({ type: 'line', line: l, hunkStart: false })

  it('pairs deletions with the additions that follow them, in order', () => {
    const d1 = line('del', 'let a = 1', 1)
    const d2 = line('del', 'let b = 2', 2)
    const a1 = line('add', 'let a = 10', 1)
    const a2 = line('add', 'let b = 20', 2)
    const a3 = line('add', 'let c = 3', 3)
    const emphasis = computeEmphasis([row(d1), row(d2), row(a1), row(a2), row(a3)], (l) => l.text)
    expect(covered(d1.text, emphasis.get(d1)!)).toEqual(['1'])
    expect(covered(a2.text, emphasis.get(a2)!)).toEqual(['20'])
    expect(emphasis.has(a3)).toBe(false) // no counterpart
  })

  it('does not pair across context lines', () => {
    const d = line('del', 'let a = 1', 1)
    const c = line('context', 'middle', 2)
    const a = line('add', 'let a = 2', 3)
    expect(computeEmphasis([row(d), row(c), row(a)], (l) => l.text).size).toBe(0)
  })
})

describe('splitByRanges', () => {
  const tokens = [
    { content: 'const ', color: '#f00' },
    { content: 'limit', color: '#0f0' },
    { content: ' = 20' },
  ]

  it('cuts tokens at range edges and keeps their colour', () => {
    expect(splitByRanges(tokens, [{ start: 8, end: 14 }], 16)).toEqual([
      { content: 'const ', color: '#f00', changed: false },
      { content: 'li', color: '#0f0', changed: false },
      { content: 'mit', color: '#0f0', changed: true },
      { content: ' = ', color: undefined, changed: true },
      { content: '20', color: undefined, changed: false },
    ])
  })

  it('leaves tokens alone when they do not match the text length', () => {
    expect(splitByRanges(tokens, [{ start: 0, end: 3 }], 99).every((s) => !s.changed)).toBe(true)
  })
})
