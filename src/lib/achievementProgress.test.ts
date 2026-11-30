import { describe, expect, it } from 'vitest'
import { calculateAchievementProgress, type AchievementProgressInput } from './achievementProgress'

function makeInput(overrides: Partial<AchievementProgressInput> = {}): AchievementProgressInput {
  return {
    attempts: [],
    flashcards: [],
    practiceItems: [],
    practiceSessions: [],
    practiceSessionsAvailable: true,
    sharedReviewerIds: [],
    sharedReviewersAvailable: true,
    reviewMaterials: [],
    subjects: [],
    mockExams: [],
    mockExamItems: [],
    currentStreakDays: 0,
    ...overrides,
  }
}

function mockExamItems(examId: string, subject: string, correct: number, total: number) {
  return Array.from({ length: total }, (_, index) => ({
    exam_id: examId,
    subject,
    is_correct: index < correct,
  }))
}

describe('calculateAchievementProgress', () => {
  it('unlocks the early-study achievement only before 4 AM local time', () => {
    const progress = calculateAchievementProgress(makeInput({
      attempts: [{
        practice_item_id: 'late',
        subject: 'Pharmacology',
        is_correct: true,
        created_at: new Date(2026, 0, 1, 4, 0).toISOString(),
      }],
    }))
    expect(progress['puyat-survivor'].unlocked).toBe(false)

    const earlyProgress = calculateAchievementProgress(makeInput({
      attempts: [{
        practice_item_id: 'early',
        subject: 'Pharmacology',
        is_correct: true,
        created_at: new Date(2026, 0, 1, 3, 59).toISOString(),
      }],
    }))
    expect(earlyProgress['puyat-survivor']).toMatchObject({ percentage: 100, unlocked: true })
  })

  it('requires a submitted timed 100-item exam and supports the 30-day streak alternative', () => {
    const progress = calculateAchievementProgress(makeInput({
      mockExams: [
        { id: 'abandoned', total_items: 100, duration_minutes: 120, status: 'in_progress', score: null },
        { id: 'untimed', total_items: 100, duration_minutes: 0, status: 'submitted', score: 80 },
        { id: 'complete', total_items: 100, duration_minutes: 120, status: 'submitted', score: 80 },
      ],
      currentStreakDays: 30,
    }))

    expect(progress['scantron-ready']).toMatchObject({ percentage: 100, unlocked: true })
    expect(progress['cum-laude-grind']).toMatchObject({ percentage: 100, unlocked: true })
  })

  it('counts unique correctly answered questions under the QA subject tags', () => {
    const progress = calculateAchievementProgress(makeInput({
      practiceItems: [
        { id: 'analysis', material_id: 'analysis-review', subject: 'Pharmaceutical Analysis' },
        { id: 'manufacturing', material_id: null, subject: 'Manufacturing' },
        { id: 'other', material_id: null, subject: 'Pharmacology' },
      ],
      reviewMaterials: [
        { id: 'analysis-review', title: 'QC lab', subject: 'Chemistry', subject_folder_id: null },
      ],
      attempts: [
        { practice_item_id: 'analysis', subject: 'Chemistry', is_correct: false },
        { practice_item_id: 'analysis', subject: 'Chemistry', is_correct: true },
        { practice_item_id: 'analysis', subject: 'Chemistry', is_correct: true },
        { practice_item_id: 'manufacturing', subject: 'Manufacturing', is_correct: true },
        { practice_item_id: 'other', subject: 'Pharmacology', is_correct: true },
      ],
    }))

    expect(progress['zero-defect-qa']).toMatchObject({ percentage: 4, unlocked: false })
    expect(progress['zero-defect-qa'].detail).toContain('2 / 50')
  })

  it('requires every PhLE module to reach 50% as well as a 75% overall score', () => {
    const exam = { id: 'exam', total_items: 100, duration_minutes: 180, status: 'submitted', score: 75 }
    const failedByModule = [
      ...mockExamItems('exam', 'Module A', 4, 10),
      ...mockExamItems('exam', 'Module B', 71, 90),
    ]
    const failed = calculateAchievementProgress(makeInput({ mockExams: [exam], mockExamItems: failedByModule }))
    expect(failed['panunumpa-ready'].unlocked).toBe(false)

    const passedByModule = [
      ...mockExamItems('exam', 'Module A', 5, 10),
      ...mockExamItems('exam', 'Module B', 70, 90),
    ]
    const passed = calculateAchievementProgress(makeInput({ mockExams: [exam], mockExamItems: passedByModule }))
    expect(passed['panunumpa-ready']).toMatchObject({ percentage: 100, unlocked: true })
  })

  it('tracks the criteria supported by saved clinical sessions and reviewer shares', () => {
    const progress = calculateAchievementProgress(makeInput())
    expect(progress['clinical-ward-rph']).toMatchObject({ percentage: 0, trackingAvailable: true })
    expect(progress['block-section-hero']).toMatchObject({ percentage: 0, trackingAvailable: true })
  })

  it('marks only the data source that failed as unavailable and includes its reason', () => {
    const progress = calculateAchievementProgress(makeInput({
      practiceSessionsAvailable: false,
      practiceSessionsError: 'permission denied for table practice_sessions',
    }))

    expect(progress['clinical-ward-rph']).toMatchObject({ percentage: null, trackingAvailable: false })
    expect(progress['clinical-ward-rph'].detail).toContain('permission denied for table practice_sessions')
    expect(progress['clinical-ward-rph'].detail).toContain('202611300001_achievement_progress_tracking.sql')
    expect(progress['scantron-ready']).toMatchObject({ percentage: 0, trackingAvailable: true })
  })

  it('counts completed clinical quiz sessions at 85% or higher only', () => {
    const progress = calculateAchievementProgress(makeInput({
      practiceItems: [
        { id: 'pharm-1', material_id: null, subject: 'Pharmacology' },
        { id: 'clinical-1', material_id: null, subject: 'Clinical Pharmacy' },
        { id: 'other-1', material_id: null, subject: 'Pharmaceutical Chemistry' },
      ],
      practiceSessions: [
        { practice_item_ids: ['pharm-1'], completed_at: '2026-01-01T10:00:00Z', score: 90 },
        { practice_item_ids: ['clinical-1'], completed_at: '2026-01-02T10:00:00Z', score: 85 },
        { practice_item_ids: ['pharm-1'], completed_at: '2026-01-03T10:00:00Z', score: 84 },
        { practice_item_ids: ['other-1'], completed_at: '2026-01-04T10:00:00Z', score: 100 },
        { practice_item_ids: ['pharm-1'], completed_at: null, score: 100 },
      ],
    }))

    expect(progress['clinical-ward-rph']).toMatchObject({ percentage: 40, unlocked: false })
    expect(progress['clinical-ward-rph'].detail).toContain('2 / 5')
  })

  it('counts distinct shared reviewers once even when sent to multiple friends', () => {
    const progress = calculateAchievementProgress(makeInput({
      sharedReviewerIds: ['reviewer-a', 'reviewer-a', 'reviewer-b'],
    }))

    expect(progress['block-section-hero']).toMatchObject({ percentage: 67, unlocked: false })
    expect(progress['block-section-hero'].detail).toBe('2 / 3 distinct reviewers shared with friends.')
  })

  it('counts reviewed flashcards that meet the spaced-repetition mastery threshold', () => {
    const flashcards = Array.from({ length: 1000 }, () => ({
      material_id: null,
      last_quality: 4,
      repetitions: 3,
    }))
    const progress = calculateAchievementProgress(makeInput({ flashcards }))
    expect(progress['future-topnotcher']).toMatchObject({ percentage: 100, unlocked: true })
  })
})
