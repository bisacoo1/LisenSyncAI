import { describe, expect, it } from 'vitest'
import { computeMockSubjectPerformance, selectLatestScoredMockExam } from '../src/lib/boardReadiness'
import type { MockExam } from '../src/types'

function exam(overrides: Partial<MockExam>): MockExam {
  return {
    id: 'exam',
    user_id: 'user',
    board_program: 'pharmacy',
    title: 'PhLE Mock Exam',
    duration_minutes: 240,
    tos: null,
    total_items: 1,
    status: 'submitted',
    started_at: '2026-01-01T00:00:00.000Z',
    submitted_at: '2026-01-01T01:00:00.000Z',
    score: 80,
    passed: true,
    ...overrides,
  }
}

describe('mock exam readiness', () => {
  it('uses the latest submitted mock with a score and ignores in-progress exams', () => {
    const latest = exam({ id: 'latest', submitted_at: '2026-02-01T01:00:00.000Z', score: 68, passed: false })

    expect(selectLatestScoredMockExam([
      latest,
      exam({ id: 'in-progress', status: 'in_progress', submitted_at: null, score: null }),
      exam({ id: 'older', submitted_at: '2026-01-01T01:00:00.000Z' }),
    ])).toBe(latest)
  })

  it('does not create readiness without a scored submitted mock', () => {
    expect(selectLatestScoredMockExam([
      exam({ status: 'in_progress', score: null, submitted_at: null }),
      exam({ status: 'submitted', score: null }),
    ])).toBeNull()
  })

  it('ranks module performance from scored mock items and ignores ungraded items', () => {
    expect(computeMockSubjectPerformance([
      { subject: 'Pharmacology', is_correct: false },
      { subject: 'Pharmacology', is_correct: true },
      { subject: 'Pharmaceutics', is_correct: true },
      { subject: 'Pharmaceutics', is_correct: null },
    ])).toEqual([
      { subject: 'Pharmacology', correct: 1, total: 2, percent: 50 },
      { subject: 'Pharmaceutics', correct: 1, total: 1, percent: 100 },
    ])
  })
})
