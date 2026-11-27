import { useEffect, useState } from 'react'
import type { FileDiff } from '../../../shared/domain'
import { detectLanguage } from '../lib/language'
import { KNOWN_LANGUAGES, tokenize, type Token } from './highlighter'

/** Tokens per line number, for each side of a diff. */
export interface FileTokens {
  readonly old: ReadonlyMap<number, Token[]>
  readonly new: ReadonlyMap<number, Token[]>
}

const MAX_HIGHLIGHT_LINES = 6_000
const CACHE_LIMIT = 200
const cache = new Map<string, FileTokens>()

/** Strips a trailing CR so CRLF files render and tokenize cleanly. */
export const displayText = (text: string): string => (text.endsWith('\r') ? text.slice(0, -1) : text)

/**
 * Highlights both sides of a file's diff. The old side is reconstructed from
 * hunk lines; the new side uses the full file once it's loaded (for context
 * expansion), which also gives more accurate tokens.
 */
export function useFileHighlight(file: FileDiff, fullNewLines: readonly string[] | null): FileTokens | null {
  const path = file.newPath ?? file.oldPath ?? ''
  const lang = detectLanguage(path, KNOWN_LANGUAGES)
  const key = `${file.fingerprint}:${path}:${fullNewLines ? 'full' : 'hunks'}`
  const [state, setState] = useState<{ key: string; tokens: FileTokens } | null>(null)

  useEffect(() => {
    if (!lang) return
    const cached = cache.get(key)
    if (cached) {
      setState({ key, tokens: cached })
      return
    }
    let current = true
    void computeTokens(file, fullNewLines, lang)
      .then((tokens) => {
        if (!tokens) return
        remember(key, tokens)
        if (current) setState({ key, tokens })
      })
      .catch(() => undefined) // highlighting is best-effort
    return () => {
      current = false
    }
  }, [key, lang, file, fullNewLines])

  return state?.key === key ? state.tokens : null
}

async function computeTokens(file: FileDiff, fullNewLines: readonly string[] | null, lang: string): Promise<FileTokens | null> {
  const oldSide: { line: number; text: string }[] = []
  const newSide: { line: number; text: string }[] = []
  for (const hunk of file.hunks) {
    for (const line of hunk.lines) {
      if (line.oldLine !== null) oldSide.push({ line: line.oldLine, text: displayText(line.text) })
      if (line.newLine !== null && !fullNewLines) newSide.push({ line: line.newLine, text: displayText(line.text) })
    }
  }
  if (fullNewLines) fullNewLines.forEach((text, i) => newSide.push({ line: i + 1, text: displayText(text) }))

  if (oldSide.length + newSide.length > MAX_HIGHLIGHT_LINES) return null

  const [oldTokens, newTokens] = await Promise.all([
    tokenize(oldSide.map((l) => l.text), lang),
    tokenize(newSide.map((l) => l.text), lang),
  ])
  return { old: byLine(oldSide, oldTokens), new: byLine(newSide, newTokens) }
}

function byLine(side: readonly { line: number }[], tokens: Token[][]): Map<number, Token[]> {
  const map = new Map<number, Token[]>()
  side.forEach((entry, i) => {
    const lineTokens = tokens[i]
    if (lineTokens) map.set(entry.line, lineTokens)
  })
  return map
}

function remember(key: string, tokens: FileTokens): void {
  cache.set(key, tokens)
  if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value!)
}
