import type { CollapseReason, FileDiff } from '../../shared/domain'
import type { ParsedFileDiff } from './parse'

/** Files with more changed lines than this start collapsed. */
export const LARGE_DIFF_LINES = 1_500

const GENERATED_PATTERNS: readonly RegExp[] = [
  /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|npm-shrinkwrap\.json)$/,
  /(^|\/)(Cargo\.lock|Gemfile\.lock|poetry\.lock|uv\.lock|Pipfile\.lock|composer\.lock|go\.sum|flake\.lock|Podfile\.lock|mix\.lock|pubspec\.lock)$/,
  /\.min\.(js|css)$/,
  /\.(js|css)\.map$/,
  /\.snap$/,
]

export function isGeneratedPath(path: string): boolean {
  return GENERATED_PATTERNS.some((pattern) => pattern.test(path))
}

/**
 * Decides which files start collapsed.
 * @param attributeGenerated paths marked `linguist-generated` via .gitattributes
 */
export function classify(files: readonly ParsedFileDiff[], attributeGenerated: ReadonlySet<string>): FileDiff[] {
  return files.map((file) => ({ ...file, collapseReason: collapseReason(file, attributeGenerated) }))
}

function collapseReason(file: ParsedFileDiff, attributeGenerated: ReadonlySet<string>): CollapseReason | null {
  if (attributeGenerated.has(file.id) || isGeneratedPath(file.id)) return 'generated'
  if (file.additions + file.deletions > LARGE_DIFF_LINES) return 'large'
  if (file.status === 'deleted') return 'deleted'
  return null
}
