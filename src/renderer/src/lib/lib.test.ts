import { describe, expect, it } from 'vitest'
import type { DiffLine, Hunk } from '../../../shared/domain'
import { buildFileTree, flattenFiles } from './fileTree'
import { fuzzyFilter, fuzzyScore } from './fuzzy'
import { detectLanguage } from './language'
import { buildRows, computeGaps, expandGap, toSplitRows, type Row } from './rows'

const ctx = (oldLine: number, newLine: number): DiffLine => ({ kind: 'context', oldLine, newLine, text: `L${newLine}`, noNewline: false })
const add = (newLine: number): DiffLine => ({ kind: 'add', oldLine: null, newLine, text: `+${newLine}`, noNewline: false })
const del = (oldLine: number): DiffLine => ({ kind: 'del', oldLine, newLine: null, text: `-${oldLine}`, noNewline: false })

const hunk = (oldStart: number, oldLines: number, newStart: number, newLines: number, lines: DiffLine[]): Hunk => ({
  oldStart,
  oldLines,
  newStart,
  newLines,
  section: '',
  lines,
})

// File of 100 new lines; hunk 1 at new 10-12, hunk 2 at new 50-52 (one line added before it).
const hunks = [
  hunk(10, 3, 10, 3, [ctx(10, 10), ctx(11, 11), ctx(12, 12)]),
  hunk(50, 2, 50, 3, [ctx(50, 50), add(51), ctx(51, 52)]),
]
const fileLines = Array.from({ length: 100 }, (_, i) => `L${i + 1}`)

describe('computeGaps', () => {
  it('computes leading, middle and trailing gaps', () => {
    expect(computeGaps(hunks, 100)).toEqual([
      { index: 0, newFrom: 1, oldFrom: 1, length: 9 },
      { index: 1, newFrom: 13, oldFrom: 13, length: 37 },
      { index: 2, newFrom: 53, oldFrom: 52, length: 48 },
    ])
  })

  it('leaves trailing length unknown until the file is loaded', () => {
    expect(computeGaps(hunks, null).at(-1)!.length).toBeNull()
  })

  it('handles pure-insertion hunks (zero old lines)', () => {
    const gaps = computeGaps([hunk(5, 0, 6, 2, [add(6), add(7)])], 10)
    expect(gaps).toEqual([
      { index: 0, newFrom: 1, oldFrom: 1, length: 5 },
      { index: 1, newFrom: 8, oldFrom: 6, length: 3 },
    ])
  })
})

describe('buildRows', () => {
  const gapRows = (rows: Row[]) => rows.filter((r) => r.type === 'gap')

  it('emits a gap row before each hunk and a trailing one', () => {
    const rows = buildRows({ hunks, expansions: new Map(), fileLines: null, expandable: true })
    expect(gapRows(rows).map((r) => [r.hidden, r.directions])).toEqual([
      [9, ['all']],
      [37, ['down', 'up']],
      [null, ['down']],
    ])
    expect(rows.filter((r) => r.type === 'line' && r.hunkStart)).toHaveLength(2)
  })

  it('reveals context with correct old/new line numbers', () => {
    const expansions = new Map([[1, expandGap(undefined, 'down', 37)]])
    const rows = buildRows({ hunks, expansions, fileLines, expandable: true })
    const revealed = rows.filter((r) => r.type === 'line' && !r.hunkStart && r.line.newLine! >= 13 && r.line.newLine! < 50)
    expect(revealed).toHaveLength(20)
    expect(revealed[0]).toMatchObject({ line: { oldLine: 13, newLine: 13, text: 'L13' } })
    expect(gapRows(rows)[1]).toMatchObject({ hidden: 17, directions: ['all'] })
  })

  it('reveals the last lines before a hunk when expanding up', () => {
    const expansions = new Map([[1, expandGap(undefined, 'up', 37)]])
    const rows = buildRows({ hunks, expansions, fileLines, expandable: true })
    const before = rows.findIndex((r) => r.type === 'line' && r.hunkStart && r.line.newLine === 50)
    expect(rows[before - 1]).toMatchObject({ type: 'line', line: { oldLine: 49, newLine: 49 } })
  })

  it('drops the trailing gap once fully revealed', () => {
    const expansions = new Map([[2, expandGap(undefined, 'all', 48)]])
    const rows = buildRows({ hunks, expansions, fileLines, expandable: true })
    expect(rows.at(-1)).toMatchObject({ type: 'line', line: { newLine: 100, oldLine: 99 } })
  })

  it('shows only hunk headers when not expandable', () => {
    const rows = buildRows({ hunks, expansions: new Map(), fileLines: null, expandable: false })
    expect(gapRows(rows).map((r) => r.directions)).toEqual([[], []])
  })
})

describe('toSplitRows', () => {
  it('pairs deletions with following additions', () => {
    const rows: Row[] = [ctx(1, 1), del(2), del(3), add(2), ctx(4, 3)].map((line, i) => ({
      type: 'line',
      line,
      hunkStart: i === 0,
    }))
    expect(toSplitRows(rows).map((r) => (r.type === 'split' ? [r.left?.text ?? null, r.right?.text ?? null] : 'gap'))).toEqual([
      ['L1', 'L1'],
      ['-2', '+2'],
      ['-3', null],
      ['L3', 'L3'],
    ])
  })
})

describe('buildFileTree', () => {
  it('nests, compacts single-child dirs and sorts dirs first', () => {
    const tree = buildFileTree(['src/core/git/a.ts', 'src/core/git/b.ts', 'README.md', 'src/ui/x.tsx', 'src/main.ts'])
    expect(tree.map((n) => n.name)).toEqual(['src', 'README.md'])
    const src = tree[0]!
    expect(src.type === 'dir' && src.children.map((n) => n.name)).toEqual(['core/git', 'ui', 'main.ts'])
    expect(flattenFiles(tree)).toEqual(['src/core/git/a.ts', 'src/core/git/b.ts', 'src/ui/x.tsx', 'src/main.ts', 'README.md'])
  })

  it('compacts a chain at the root', () => {
    const tree = buildFileTree(['a/b/c/file.ts'])
    expect(tree[0]).toMatchObject({ type: 'dir', name: 'a/b/c', path: 'a/b/c' })
  })
})

describe('fuzzy', () => {
  it('matches subsequences and rejects non-matches', () => {
    expect(fuzzyScore('rpo', 'src/core/git/repository.ts')).not.toBeNull()
    expect(fuzzyScore('xyz', 'src/core/git/repository.ts')).toBeNull()
  })

  it('ranks file-name and consecutive matches higher', () => {
    const paths = ['src/repo/other/index.ts', 'src/core/git/repository.ts', 'readme.md']
    expect(fuzzyFilter('repository', paths, (p) => p)[0]).toBe('src/core/git/repository.ts')
  })
})

describe('detectLanguage', () => {
  const known = new Set(['typescript', 'tsx', 'javascript', 'docker', 'make', 'yaml', 'json', 'rust'])

  it('detects by extension, override and filename', () => {
    expect(detectLanguage('src/a.ts', new Set(['ts', ...known]))).toBe('ts')
    expect(detectLanguage('src/a.mts', known)).toBe('typescript')
    expect(detectLanguage('Dockerfile', known)).toBe('docker')
    expect(detectLanguage('sub/Makefile', known)).toBe('make')
    expect(detectLanguage('ci.yml', known)).toBe('yaml')
    expect(detectLanguage('LICENSE', known)).toBeNull()
  })
})
