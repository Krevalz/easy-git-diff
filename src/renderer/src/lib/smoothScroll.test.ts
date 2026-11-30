import { describe, expect, it } from 'vitest'
import { animationStart, easeOutCubic, scrollDuration } from './smoothScroll'

describe('smooth scroll math', () => {
  it('eases from 0 to 1, fast at first', () => {
    expect(easeOutCubic(0)).toBe(0)
    expect(easeOutCubic(1)).toBe(1)
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.5)
  })

  it('keeps durations within a tight range', () => {
    expect(scrollDuration(0)).toBe(160)
    expect(scrollDuration(500)).toBe(220)
    expect(scrollDuration(-500)).toBe(220)
    expect(scrollDuration(100_000)).toBe(380)
  })

  it('animates short jumps from the current position', () => {
    expect(animationStart(0, 900, 800)).toBe(0)
    expect(animationStart(1000, 200, 800)).toBe(1000)
  })

  it('snaps most of the way on long jumps, in either direction', () => {
    expect(animationStart(0, 10_000, 800)).toBe(8_800)
    expect(animationStart(10_000, 0, 800)).toBe(1_200)
  })
})
