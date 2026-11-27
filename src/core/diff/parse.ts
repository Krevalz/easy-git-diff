import type { DiffLine, FileDiff, FileStatus, Hunk } from '../../shared/domain'
import { readQuoted, stripPrefix, unquotePath } from './quoting'

/** A parsed file before app-level classification (collapse rules) is applied. */
export type ParsedFileDiff = Omit<FileDiff, 'collapseReason'>

export interface ParseLimits {
  /** Files with more changed lines than this keep their stats but drop hunks. */
  readonly maxChangedLinesPerFile: number
}

export const DEFAULT_PARSE_LIMITS: ParseLimits = { maxChangedLinesPerFile: 20_000 }

const HUNK_HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@ ?(.*)$/
const NULL_HASH = /^0+$/

interface Header {
  oldPath: string | null
  newPath: string | null
  oldMode: string | null
  newMode: string | null
  similarity: number | null
  isNew: boolean
  isDeleted: boolean
  isRename: boolean
  isCopy: boolean
  isBinary: boolean
  indexLine: string | null
}

/**
 * Parses `git diff` patch output (two-revision or revision-vs-worktree; not
 * combined diffs). Expects default `a/` and `b/` prefixes.
 */
export function parseUnifiedDiff(text: string, limits: ParseLimits = DEFAULT_PARSE_LIMITS): ParsedFileDiff[] {
  const lines = text.split('\n')
  if (lines.at(-1) === '') lines.pop()

  const files: ParsedFileDiff[] = []
  let i = 0
  while (i < lines.length) {
    if (!lines[i]!.startsWith('diff --git ')) {
      i++
      continue
    }
    const start = i
    const header = initialHeader(lines[i]!)
    i = parseExtendedHeader(lines, i + 1, header)

    const hunks: Hunk[] = []
    while (i < lines.length && lines[i]!.startsWith('@@ ')) {
      const parsed = parseHunk(lines, i)
      if (!parsed) break
      hunks.push(parsed.hunk)
      i = parsed.next
    }

    files.push(buildFile(header, hunks, lines.slice(start, i), limits))
  }
  return files
}

function initialHeader(diffLine: string): Header {
  const [a, b] = splitDiffGitPaths(diffLine.slice('diff --git '.length))
  return {
    oldPath: a,
    newPath: b,
    oldMode: null,
    newMode: null,
    similarity: null,
    isNew: false,
    isDeleted: false,
    isRename: false,
    isCopy: false,
    isBinary: false,
    indexLine: null,
  }
}

/**
 * The `diff --git a/X b/Y` line is ambiguous when paths contain spaces. When
 * there's no rename both halves are equal, which we use to split reliably;
 * renames and copies are corrected later from their explicit header lines.
 */
function splitDiffGitPaths(rest: string): [string | null, string | null] {
  if (rest.startsWith('"')) {
    const a = readQuoted(rest, 0)
    const bRaw = rest.slice(a.end + 1)
    return [stripPrefix(a.value, 'a/'), stripPrefix(unquotePath(bRaw), 'b/')]
  }
  const quotedB = rest.indexOf(' "')
  if (quotedB !== -1) {
    return [stripPrefix(rest.slice(0, quotedB), 'a/'), stripPrefix(unquotePath(rest.slice(quotedB + 1)), 'b/')]
  }
  if (rest.length % 2 === 1) {
    const half = (rest.length - 1) / 2
    const a = rest.slice(0, half)
    const b = rest.slice(half + 1)
    if (a.startsWith('a/') && b.startsWith('b/') && a.slice(2) === b.slice(2)) {
      return [a.slice(2), b.slice(2)]
    }
  }
  const split = rest.indexOf(' b/')
  if (split === -1) return [null, null]
  return [stripPrefix(rest.slice(0, split), 'a/'), rest.slice(split + 3)]
}

function parseExtendedHeader(lines: readonly string[], from: number, h: Header): number {
  let i = from
  for (; i < lines.length; i++) {
    const line = lines[i]!
    if (line.startsWith('@@ ') || line.startsWith('diff --git ')) break

    if (line.startsWith('old mode ')) h.oldMode = line.slice(9)
    else if (line.startsWith('new mode ')) h.newMode = line.slice(9)
    else if (line.startsWith('deleted file mode ')) {
      h.isDeleted = true
      h.oldMode = line.slice(18)
    } else if (line.startsWith('new file mode ')) {
      h.isNew = true
      h.newMode = line.slice(14)
    } else if (line.startsWith('similarity index ')) h.similarity = parseInt(line.slice(17), 10)
    else if (line.startsWith('rename from ')) {
      h.isRename = true
      h.oldPath = unquotePath(line.slice(12))
    } else if (line.startsWith('rename to ')) h.newPath = unquotePath(line.slice(10))
    else if (line.startsWith('copy from ')) {
      h.isCopy = true
      h.oldPath = unquotePath(line.slice(10))
    } else if (line.startsWith('copy to ')) h.newPath = unquotePath(line.slice(8))
    else if (line.startsWith('index ')) {
      h.indexLine = line.slice(6)
      const mode = line.split(' ')[2]
      if (mode) {
        h.oldMode ??= mode
        h.newMode ??= mode
      }
    } else if (line.startsWith('--- ')) {
      const p = parsePatchPath(line.slice(4))
      if (p === null) h.isNew = true
      else h.oldPath = stripPrefix(p, 'a/')
    } else if (line.startsWith('+++ ')) {
      const p = parsePatchPath(line.slice(4))
      if (p === null) h.isDeleted = true
      else h.newPath = stripPrefix(p, 'b/')
    } else if (line.startsWith('Binary files ') || line === 'GIT binary patch') h.isBinary = true
  }
  return i
}

/** Paths on `---`/`+++` lines; git appends a tab when the name contains a space. */
function parsePatchPath(raw: string): string | null {
  const trimmed = raw.endsWith('\t') ? raw.slice(0, -1) : raw
  if (trimmed === '/dev/null') return null
  return unquotePath(trimmed)
}

function parseHunk(lines: readonly string[], from: number): { hunk: Hunk; next: number } | null {
  const match = HUNK_HEADER.exec(lines[from]!)
  if (!match) return null
  const oldStart = Number(match[1])
  const oldLines = match[2] === undefined ? 1 : Number(match[2])
  const newStart = Number(match[3])
  const newLines = match[4] === undefined ? 1 : Number(match[4])

  const out: DiffLine[] = []
  let oldNo = oldStart
  let newNo = newStart
  let oldLeft = oldLines
  let newLeft = newLines
  let i = from + 1

  while (i < lines.length) {
    const line = lines[i]!
    const marker = line[0]
    if (marker === '\\') {
      const prev = out.pop()
      if (prev) out.push({ ...prev, noNewline: true })
      i++
      continue
    }
    if (oldLeft <= 0 && newLeft <= 0) break

    const text = line.slice(1)
    if (marker === '+') {
      out.push({ kind: 'add', oldLine: null, newLine: newNo++, text, noNewline: false })
      newLeft--
    } else if (marker === '-') {
      out.push({ kind: 'del', oldLine: oldNo++, newLine: null, text, noNewline: false })
      oldLeft--
    } else if (marker === ' ' || line === '') {
      out.push({ kind: 'context', oldLine: oldNo++, newLine: newNo++, text, noNewline: false })
      oldLeft--
      newLeft--
    } else {
      break // malformed; stop this hunk
    }
    i++
  }

  return {
    hunk: { oldStart, oldLines, newStart, newLines, section: match[5] ?? '', lines: out },
    next: i,
  }
}

function buildFile(h: Header, hunks: Hunk[], rawSection: readonly string[], limits: ParseLimits): ParsedFileDiff {
  let additions = 0
  let deletions = 0
  for (const hunk of hunks) {
    for (const line of hunk.lines) {
      if (line.kind === 'add') additions++
      else if (line.kind === 'del') deletions++
    }
  }

  const status: FileStatus = h.isNew
    ? 'added'
    : h.isDeleted
      ? 'deleted'
      : h.isRename
        ? 'renamed'
        : h.isCopy
          ? 'copied'
          : 'modified'

  const oldPath = status === 'added' ? null : h.oldPath
  const newPath = status === 'deleted' ? null : h.newPath
  const isTooLarge = additions + deletions > limits.maxChangedLinesPerFile

  return {
    id: newPath ?? oldPath ?? '',
    status,
    oldPath,
    newPath,
    oldMode: h.oldMode,
    newMode: h.newMode,
    similarity: h.similarity,
    isBinary: h.isBinary,
    isTooLarge,
    additions,
    deletions,
    hunks: isTooLarge ? [] : hunks,
    fingerprint: fingerprint(h, rawSection),
  }
}

/**
 * Prefer blob ids from the `index` line: they identify content, so toggling
 * options like "hide whitespace" doesn't change the fingerprint. Fall back to
 * hashing the patch text when ids are unavailable (e.g. worktree placeholders).
 */
function fingerprint(h: Header, rawSection: readonly string[]): string {
  const ids = h.indexLine?.split(' ')[0]?.split('..')
  const usable = ids?.length === 2 && !ids.some((id) => NULL_HASH.test(id))
  const source = usable ? `${h.indexLine}|${h.oldPath}|${h.newPath}` : rawSection.join('\n')
  return fnv1a(source)
}

function fnv1a(input: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}
