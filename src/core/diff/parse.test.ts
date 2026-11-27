import { describe, expect, it } from 'vitest'
import { parseUnifiedDiff } from './parse'
import { readQuoted, unquotePath } from './quoting'

const patch = (...lines: string[]): string => lines.join('\n') + '\n'

describe('parseUnifiedDiff', () => {
  it('parses a modified file with line numbers', () => {
    const [file] = parseUnifiedDiff(
      patch(
        'diff --git a/src/app.ts b/src/app.ts',
        'index 1111111..2222222 100644',
        '--- a/src/app.ts',
        '+++ b/src/app.ts',
        '@@ -1,3 +1,4 @@ function main() {',
        ' const a = 1',
        '-const b = 2',
        '+const b = 3',
        '+const c = 4',
        ' export {}',
      ),
    )
    expect(file).toMatchObject({
      id: 'src/app.ts',
      status: 'modified',
      oldPath: 'src/app.ts',
      newPath: 'src/app.ts',
      oldMode: '100644',
      additions: 2,
      deletions: 1,
    })
    const hunk = file!.hunks[0]!
    expect(hunk).toMatchObject({ oldStart: 1, oldLines: 3, newStart: 1, newLines: 4, section: 'function main() {' })
    expect(hunk.lines.map((l) => [l.kind, l.oldLine, l.newLine, l.text])).toEqual([
      ['context', 1, 1, 'const a = 1'],
      ['del', 2, null, 'const b = 2'],
      ['add', null, 2, 'const b = 3'],
      ['add', null, 3, 'const c = 4'],
      ['context', 3, 4, 'export {}'],
    ])
  })

  it('parses added, deleted and multiple files', () => {
    const files = parseUnifiedDiff(
      patch(
        'diff --git a/new.txt b/new.txt',
        'new file mode 100644',
        'index 0000000..3333333',
        '--- /dev/null',
        '+++ b/new.txt',
        '@@ -0,0 +1 @@',
        '+hello',
        'diff --git a/gone.txt b/gone.txt',
        'deleted file mode 100644',
        'index 4444444..0000000',
        '--- a/gone.txt',
        '+++ /dev/null',
        '@@ -1,2 +0,0 @@',
        '-bye',
        '-now',
      ),
    )
    expect(files.map((f) => [f.id, f.status, f.oldPath, f.newPath, f.additions, f.deletions])).toEqual([
      ['new.txt', 'added', null, 'new.txt', 1, 0],
      ['gone.txt', 'deleted', 'gone.txt', null, 0, 2],
    ])
    expect(files[0]!.hunks[0]!.lines[0]).toMatchObject({ kind: 'add', newLine: 1 })
  })

  it('parses renames, including paths with spaces', () => {
    const [file] = parseUnifiedDiff(
      patch(
        'diff --git a/old name.ts b/new name.ts',
        'similarity index 90%',
        'rename from old name.ts',
        'rename to new name.ts',
        'index 5555555..6666666 100644',
        '--- a/old name.ts\t',
        '+++ b/new name.ts\t',
        '@@ -1 +1 @@',
        '-a',
        '+b',
      ),
    )
    expect(file).toMatchObject({ status: 'renamed', oldPath: 'old name.ts', newPath: 'new name.ts', similarity: 90 })
  })

  it('splits unrenamed paths containing " b/" correctly', () => {
    const [file] = parseUnifiedDiff(
      patch('diff --git a/x b/y.bin b/x b/y.bin', 'index 1..2 100644', 'Binary files a/x b/y.bin and b/x b/y.bin differ'),
    )
    expect(file).toMatchObject({ id: 'x b/y.bin', isBinary: true, hunks: [] })
  })

  it('handles quoted paths', () => {
    const [file] = parseUnifiedDiff(
      patch(
        'diff --git "a/tab\\there.txt" "b/tab\\there.txt"',
        'index 1111111..2222222 100644',
        '--- "a/tab\\there.txt"',
        '+++ "b/tab\\there.txt"',
        '@@ -1 +1 @@',
        '-x',
        '+y',
      ),
    )
    expect(file!.id).toBe('tab\there.txt')
  })

  it('marks lines without trailing newline', () => {
    const [file] = parseUnifiedDiff(
      patch(
        'diff --git a/a b/a',
        'index 1111111..2222222 100644',
        '--- a/a',
        '+++ b/a',
        '@@ -1 +1 @@',
        '-old',
        '\\ No newline at end of file',
        '+new',
        '\\ No newline at end of file',
      ),
    )
    expect(file!.hunks[0]!.lines.map((l) => [l.kind, l.noNewline])).toEqual([
      ['del', true],
      ['add', true],
    ])
  })

  it('parses mode-only changes', () => {
    const [file] = parseUnifiedDiff(patch('diff --git a/run.sh b/run.sh', 'old mode 100644', 'new mode 100755'))
    expect(file).toMatchObject({ status: 'modified', oldMode: '100644', newMode: '100755', hunks: [] })
  })

  it('drops hunks of oversized files but keeps stats', () => {
    const lines = Array.from({ length: 10 }, (_, i) => `+line ${i}`)
    const [file] = parseUnifiedDiff(
      patch('diff --git a/big b/big', 'new file mode 100644', '--- /dev/null', '+++ b/big', '@@ -0,0 +1,10 @@', ...lines),
      { maxChangedLinesPerFile: 5 },
    )
    expect(file).toMatchObject({ isTooLarge: true, additions: 10, hunks: [] })
  })

  it('fingerprints by content ids, independent of hunk rendering', () => {
    const make = (hunkLine: string): string =>
      patch('diff --git a/f b/f', 'index abc1234..def5678 100644', '--- a/f', '+++ b/f', '@@ -1 +1 @@', '-x', hunkLine)
    expect(parseUnifiedDiff(make('+y'))[0]!.fingerprint).toBe(parseUnifiedDiff(make('+z'))[0]!.fingerprint)
  })
})

describe('quoting', () => {
  it('decodes octal-escaped UTF-8 bytes', () => {
    expect(unquotePath('"caf\\303\\251.txt"')).toBe('café.txt')
  })

  it('reports the end of a quoted token', () => {
    expect(readQuoted('"a b" rest', 0)).toEqual({ value: 'a b', end: 5 })
  })

  it('leaves unquoted paths alone', () => {
    expect(unquotePath('plain/path.ts')).toBe('plain/path.ts')
  })
})
