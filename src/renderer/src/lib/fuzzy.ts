/**
 * Subsequence fuzzy matching for quick-open. Higher scores are better;
 * `null` means no match. Rewards consecutive runs, segment starts and
 * matches in the file name over the directory.
 */
export function fuzzyScore(query: string, target: string): number | null {
  const q = query.toLowerCase()
  if (q.length === 0) return 0
  const t = target.toLowerCase()
  const nameStart = target.lastIndexOf('/') + 1

  let score = 0
  let ti = 0
  let streak = 0
  for (const ch of q) {
    const found = t.indexOf(ch, ti)
    if (found === -1) return null
    streak = found === ti ? streak + 1 : 0
    score += 1 + streak * 2
    const prev = target[found - 1]
    if (found === 0 || prev === '/' || prev === '-' || prev === '_' || prev === '.') score += 3
    if (found >= nameStart) score += 2
    ti = found + 1
  }
  // Prefer shorter paths for equal matches.
  return score - target.length * 0.01
}

export function fuzzyFilter<T>(query: string, items: readonly T[], key: (item: T) => string, limit = 50): T[] {
  return items
    .map((item) => ({ item, score: fuzzyScore(query, key(item)) }))
    .filter((entry): entry is { item: T; score: number } => entry.score !== null)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.item)
}
