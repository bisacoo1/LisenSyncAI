import { describe, expect, it } from 'vitest'
import { scheduleReview } from './srs'

describe('scheduleReview', () => {
  it('caps interval_minutes at 525600 (1 year) and ease_factor at 10 for server validation', () => {
    const now = new Date('2026-11-28T10:00:00.000Z')
    const result = scheduleReview(
      { ease_factor: 2.8, interval_minutes: 250_000, repetitions: 5 },
      'easy',
      now,
    )

    expect(result.interval_minutes).toBe(525_600)
    expect(result.ease_factor).toBeLessThanOrEqual(10)
    expect(result.ease_factor).toBeGreaterThanOrEqual(1.3)
    expect(Date.parse(result.next_review_at)).toBeGreaterThan(Date.parse(result.last_reviewed_at))
  })

  it('clamps ease_factor and resets interval on again', () => {
    const now = new Date('2026-11-28T10:00:00.000Z')
    const easyCap = scheduleReview(
      { ease_factor: 10, interval_minutes: 100, repetitions: 2 },
      'easy',
      now,
    )
    expect(easyCap.ease_factor).toBe(10)

    const again = scheduleReview(
      { ease_factor: 2.5, interval_minutes: 5000, repetitions: 4 },
      'again',
      now,
    )
    expect(again.repetitions).toBe(0)
    expect(again.interval_minutes).toBe(10)
    expect(again.last_quality).toBe(1)
  })
})
