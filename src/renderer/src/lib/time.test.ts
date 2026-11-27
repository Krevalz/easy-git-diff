import { describe, expect, it } from 'vitest'
import { formatRelative } from './time'

describe('formatRelative', () => {
  const now = new Date('2026-11-27T12:00:00').getTime()

  it('formats recent times', () => {
    expect(formatRelative(now - 10_000, now)).toBe('just now')
    expect(formatRelative(now - 5 * 60_000, now)).toBe('5 min ago')
    expect(formatRelative(now - 60 * 60_000, now)).toBe('1 hour ago')
    expect(formatRelative(now - 5 * 60 * 60_000, now)).toBe('5 hours ago')
    expect(formatRelative(now - 30 * 60 * 60_000, now)).toBe('yesterday')
    expect(formatRelative(now - 3 * 24 * 60 * 60_000, now)).toBe('3 days ago')
  })

  it('falls back to dates, with year only when it differs', () => {
    expect(formatRelative(new Date('2026-03-03T10:00:00').getTime(), now)).toBe('Mar 3')
    expect(formatRelative(new Date('2025-03-03T10:00:00').getTime(), now)).toBe('Mar 3, 2025')
  })

  it('returns nothing for unknown times', () => {
    expect(formatRelative(0, now)).toBe('')
  })
})
