// SM-2 inspired spaced repetition scheduler for flashcards.
// Intervals are stored in minutes so short "again" intervals are possible.

export type ReviewQuality = 'again' | 'hard' | 'good' | 'easy'

const QUALITY_SCORE: Record<ReviewQuality, number> = {
  again: 1,
  hard: 3,
  good: 4,
  easy: 5,
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const MIN_EASE_FACTOR = 1.3
const MAX_EASE_FACTOR = 10
const MIN_INTERVAL_MINUTES = 1
const MAX_INTERVAL_MINUTES = 525_600
const MAX_REPETITIONS = 100_000

export interface SrsState {
  ease_factor?: number | null
  interval_minutes?: number | null
  repetitions?: number | null
  next_review_at?: string | null
  last_reviewed_at?: string | null
}

export interface SrsSchedule {
  ease_factor: number
  interval_minutes: number
  repetitions: number
  next_review_at: string
  last_reviewed_at: string
  last_quality: number
}

export function isCardDue(card: SrsState, now = new Date()): boolean {
  // Unseen cards are new, not due for a repeat review. A failed review can
  // reset repetitions to zero, so last_reviewed_at is the source of truth.
  if (!card.last_reviewed_at) return false
  const next = card.next_review_at
  if (!next) return true
  return new Date(next).getTime() <= now.getTime()
}

export function scheduleReview(card: SrsState & { next_review_at?: string | null }, quality: ReviewQuality, now = new Date()): SrsSchedule {
  const q = QUALITY_SCORE[quality]
  let ease = Number.isFinite(card.ease_factor) ? (card.ease_factor as number) : 2.5
  let intervalMin = Number.isFinite(card.interval_minutes) ? (card.interval_minutes as number) : 0
  let reps = Number.isFinite(card.repetitions) ? (card.repetitions as number) : 0

  // SM-2 ease factor update: q in 0..5, q<3 means failure
  ease = Math.min(MAX_EASE_FACTOR, Math.max(MIN_EASE_FACTOR, ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))))

  let intervalMs: number
  if (q < 3) {
    // Failed recall: reset progress, review again soon
    reps = 0
    intervalMs = 10 * MINUTE
  } else {
    reps = Math.min(MAX_REPETITIONS, Math.max(0, reps) + 1)
    if (reps === 1) {
      intervalMs = quality === 'easy' ? 4 * DAY : quality === 'hard' ? 12 * HOUR : DAY
    } else {
      // Grow the previous interval (stored in minutes) by the ease factor
      intervalMs = Math.max(intervalMin * ease * MINUTE, DAY)
    }
    if (quality === 'hard') intervalMs = Math.max(intervalMs * 0.6, DAY / 2)
    if (quality === 'easy') intervalMs = intervalMs * 1.3
  }

  intervalMin = Math.min(MAX_INTERVAL_MINUTES, Math.max(MIN_INTERVAL_MINUTES, Math.round(intervalMs / MINUTE)))

  return {
    ease_factor: Math.round(ease * 100) / 100,
    interval_minutes: intervalMin,
    repetitions: reps,
    next_review_at: new Date(now.getTime() + intervalMin * MINUTE).toISOString(),
    last_reviewed_at: now.toISOString(),
    last_quality: q,
  }
}
