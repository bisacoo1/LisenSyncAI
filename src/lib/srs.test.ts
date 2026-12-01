import { describe, expect, it } from 'vitest'
import { isCardDue, scheduleReview } from './srs'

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


describe('isCardDue', () => {
  const now = new Date('2026-12-01T12:00:00.000Z')

  it('treats unseen cards as new even if their initial schedule is in the past', () => {
    expect(isCardDue({ last_reviewed_at: null, next_review_at: '2026-11-30T12:00:00.000Z' }, now)).toBe(false)
    expect(isCardDue({ next_review_at: '2026-12-02T12:00:00.000Z' }, now)).toBe(false)
  })

  it('counts a reviewed card as due at or after its scheduled time', () => {
    const card = { last_reviewed_at: '2026-11-30T12:00:00.000Z', next_review_at: '2026-12-01T12:00:00.000Z', repetitions: 0 }
    expect(isCardDue(card, now)).toBe(true)
    expect(isCardDue(card, new Date('2026-12-01T11:59:59.000Z'))).toBe(false)
  })
})
