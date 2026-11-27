import { createHighlighterCore, type HighlighterCore } from 'shiki/core'
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript'
import { bundledLanguages } from 'shiki/langs'
import { bundledThemes } from 'shiki/themes'

/**
 * Lazy Shiki wrapper. Uses the JavaScript regex engine (no WASM, so the CSP
 * stays strict) and loads each grammar on first use as a separate chunk.
 */

export interface Token {
  readonly content: string
  readonly color: string | undefined
}

const THEME = 'github-dark-default'

export const KNOWN_LANGUAGES: ReadonlySet<string> = new Set(Object.keys(bundledLanguages))

let highlighter: Promise<HighlighterCore> | null = null
const languageLoads = new Map<string, Promise<void>>()

async function highlighterFor(lang: string): Promise<HighlighterCore> {
  highlighter ??= createHighlighterCore({
    themes: [bundledThemes[THEME]],
    langs: [],
    engine: createJavaScriptRegexEngine({ forgiving: true }),
  })
  const instance = await highlighter
  let load = languageLoads.get(lang)
  if (!load) {
    load = instance.loadLanguage(bundledLanguages[lang as keyof typeof bundledLanguages])
    languageLoads.set(lang, load)
  }
  await load
  return instance
}

/** Tokenizes `lines` as one document; returns one token array per input line. */
export async function tokenize(lines: readonly string[], lang: string): Promise<Token[][]> {
  const instance = await highlighterFor(lang)
  const result = instance.codeToTokensBase(lines.join('\n'), {
    lang,
    theme: THEME,
    tokenizeMaxLineLength: 1_000,
  })
  return result.map((line) => line.map((token) => ({ content: token.content, color: token.color })))
}
