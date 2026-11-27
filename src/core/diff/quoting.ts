/**
 * Git C-style path quoting. Paths containing special characters are printed
 * as `"..."` with backslash escapes and octal-escaped bytes.
 */

const SIMPLE_ESCAPES: Readonly<Record<string, number>> = {
  a: 0x07,
  b: 0x08,
  t: 0x09,
  n: 0x0a,
  v: 0x0b,
  f: 0x0c,
  r: 0x0d,
  '"': 0x22,
  '\\': 0x5c,
}

export interface QuotedToken {
  readonly value: string
  /** Index just past the token in the source string. */
  readonly end: number
}

/** Reads a quoted string starting at `start` (which must be a `"`). */
export function readQuoted(source: string, start: number): QuotedToken {
  if (source[start] !== '"') throw new Error(`Expected quote at ${start}`)
  const bytes: number[] = []
  let i = start + 1
  while (i < source.length) {
    const ch = source[i]!
    if (ch === '"') {
      return { value: Buffer.from(bytes).toString('utf8'), end: i + 1 }
    }
    if (ch === '\\') {
      const next = source[i + 1] ?? ''
      const simple = SIMPLE_ESCAPES[next]
      if (simple !== undefined) {
        bytes.push(simple)
        i += 2
        continue
      }
      const octal = /^[0-7]{3}/.exec(source.slice(i + 1, i + 4))
      if (octal) {
        bytes.push(parseInt(octal[0], 8))
        i += 4
        continue
      }
      // Unknown escape: keep it literally.
      bytes.push(0x5c)
      i += 1
      continue
    }
    const char = String.fromCodePoint(source.codePointAt(i)!)
    bytes.push(...Buffer.from(char, 'utf8'))
    i += char.length
  }
  throw new Error('Unterminated quoted path')
}

/** Unquotes a path if quoted, otherwise returns it unchanged. */
export function unquotePath(raw: string): string {
  return raw.startsWith('"') ? readQuoted(raw, 0).value : raw
}

/** Strips a single-letter diff prefix like `a/` or `b/`. */
export function stripPrefix(path: string, prefix: 'a/' | 'b/'): string {
  return path.startsWith(prefix) ? path.slice(prefix.length) : path
}
