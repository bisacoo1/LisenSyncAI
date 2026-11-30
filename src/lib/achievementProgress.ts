import type { Attempt, Flashcard, PracticeItem, ReviewMaterial, UserSubject } from '@/types'

export type AchievementProgressId =
  | 'puyat-survivor'
  | 'scantron-ready'
  | 'block-section-hero'
  | 'clinical-ward-rph'
  | 'zero-defect-qa'
  | 'cum-laude-grind'
  | 'panunumpa-ready'
  | 'future-topnotcher'

export interface AchievementProgress {
  percentage: number | null
  detail: string
  unlocked: boolean
  trackingAvailable: boolean
}

type ProgressAttempt = Pick<Attempt, 'practice_item_id' | 'subject' | 'is_correct' | 'created_at'>
type ProgressFlashcard = Pick<Flashcard, 'material_id' | 'last_quality' | 'repetitions'>
type ProgressPracticeItem = Pick<PracticeItem, 'id' | 'material_id' | 'subject'>
type ProgressPracticeSession = {
  practice_item_ids: string[]
  completed_at: string | null
  score: number | null
}
type ProgressMaterial = Pick<ReviewMaterial, 'id' | 'title' | 'subject' | 'subject_folder_id'>
type ProgressSubject = Pick<UserSubject, 'id' | 'name'>
type ProgressMockExam = {
  id: string
  total_items: number
  duration_minutes: number
  status: string
  score: number | null
}
type ProgressMockExamItem = {
  exam_id: string
  subject: string
  is_correct: boolean | null
}

export interface AchievementProgressInput {
  attempts: ProgressAttempt[]
  flashcards: ProgressFlashcard[]
  practiceItems: ProgressPracticeItem[]
  practiceSessions: ProgressPracticeSession[]
  practiceSessionsAvailable: boolean
  practiceSessionsError?: string
  sharedReviewerIds: string[]
  sharedReviewersAvailable: boolean
  sharedReviewersError?: string
  reviewMaterials: ProgressMaterial[]
  subjects: ProgressSubject[]
  mockExams: ProgressMockExam[]
  mockExamItems: ProgressMockExamItem[]
  currentStreakDays: number
}

const qualitySubjectTerms = [
  'pharmaceutical analysis',
  'quality control',
  'quality assurance',
  'qc/qa',
  'manufacturing',
]
const achievementTargets: Record<AchievementProgressId, number> = {
  'puyat-survivor': 1,
  'scantron-ready': 1,
  'block-section-hero': 3,
  'clinical-ward-rph': 5,
  'zero-defect-qa': 50,
  'cum-laude-grind': 30,
  'panunumpa-ready': 1,
  'future-topnotcher': 1000,
}

function percentage(value: number) {
  return Math.max(0, Math.min(100, Math.round(value)))
}

function trackedProgress(
  progressId: AchievementProgressId,
  value: number,
  detail: string,
): AchievementProgress {
  const target = achievementTargets[progressId]
  const cappedValue = Math.min(value, target)
  return {
    percentage: percentage((cappedValue / target) * 100),
    detail,
    unlocked: value >= target,
    trackingAvailable: true,
  }
}

function unavailableProgress(detail: string): AchievementProgress {
  return { percentage: null, detail, unlocked: false, trackingAvailable: false }
}

function matchesTerms(value: string, terms: string[]) {
  const normalized = value.toLowerCase()
  return terms.some(term => normalized.includes(term))
}

export function calculateAchievementProgress(input: AchievementProgressInput): Record<AchievementProgressId, AchievementProgress> {
  const materialsById = new Map(input.reviewMaterials.map(material => [material.id, material]))
  const subjectsById = new Map(input.subjects.map(subject => [subject.id, subject.name]))
  const subjectTextByItem = new Map(input.practiceItems.map(item => {
    const material = item.material_id ? materialsById.get(item.material_id) : undefined
    const folder = material?.subject_folder_id ? subjectsById.get(material.subject_folder_id) : undefined
    return [
      item.id,
      [item.subject, material?.subject, material?.title, folder].filter(Boolean).join(' ').toLowerCase(),
    ]
  }))
  const practiceItemsById = new Map(input.practiceItems.map(item => [item.id, item]))

  const earlyAttempt = input.attempts.some(attempt => {
    if (!attempt.created_at) return false
    const date = new Date(attempt.created_at)
    return !Number.isNaN(date.getTime()) && date.getHours() < 4
  })

  const scantronCount = input.mockExams.filter(exam =>
    exam.status === 'submitted' && exam.total_items === 100 && exam.duration_minutes > 0
  ).length

  const correctQualityQuestionIds = new Set<string>()
  for (const attempt of input.attempts) {
    if (!attempt.practice_item_id || !attempt.is_correct) continue
    const itemText = subjectTextByItem.get(attempt.practice_item_id) || ''
    const subjectText = `${attempt.subject} ${itemText}`
    if (matchesTerms(subjectText, qualitySubjectTerms)) {
      correctQualityQuestionIds.add(attempt.practice_item_id)
    }
  }

  const masteredCards = input.flashcards.filter(card =>
    (card.last_quality ?? 0) >= 4 && (card.repetitions ?? 0) >= 3
  ).length
  const clinicalQuizCount = input.practiceSessions.filter(session =>
    session.completed_at !== null
      && (session.score ?? 0) >= 85
      && session.practice_item_ids.some(id => {
        const item = practiceItemsById.get(id)
        return item !== undefined && matchesTerms(item.subject, ['pharmacology', 'clinical pharmacy'])
      })
  ).length
  const sharedReviewerCount = new Set(input.sharedReviewerIds).size

  const examItemsById = new Map<string, ProgressMockExamItem[]>()
  for (const item of input.mockExamItems) {
    const items = examItemsById.get(item.exam_id) || []
    items.push(item)
    examItemsById.set(item.exam_id, items)
  }
  const passedPhleExam = input.mockExams.some(exam => {
    if (exam.status !== 'submitted' || exam.total_items !== 100 || (exam.score ?? 0) < 75) return false
    const items = examItemsById.get(exam.id) || []
    if (items.length !== 100 || items.some(item => item.is_correct === null)) return false

    const moduleResults = new Map<string, { correct: number; total: number }>()
    for (const item of items) {
      const result = moduleResults.get(item.subject) || { correct: 0, total: 0 }
      result.total += 1
      if (item.is_correct) result.correct += 1
      moduleResults.set(item.subject, result)
    }
    return moduleResults.size > 0
      && [...moduleResults.values()].every(result => (result.correct / result.total) * 100 >= 50)
  })

  const streakDays = Math.max(0, Math.floor(input.currentStreakDays || 0))

  return {
    'puyat-survivor': earlyAttempt
      ? trackedProgress('puyat-survivor', 1, 'A quiz attempt was recorded between 12:00 AM and 4:00 AM.')
      : trackedProgress('puyat-survivor', 0, 'No quiz attempts recorded between 12:00 AM and 4:00 AM yet.'),
    'scantron-ready': trackedProgress(
      'scantron-ready',
      scantronCount,
      `${scantronCount} submitted timed 100-item mock ${scantronCount === 1 ? 'quiz' : 'quizzes'}.`,
    ),
    'block-section-hero': input.sharedReviewersAvailable
      ? trackedProgress(
        'block-section-hero',
        sharedReviewerCount,
        `${Math.min(sharedReviewerCount, 3)} / 3 distinct reviewers shared with friends.`,
      )
      : unavailableProgress(
        `Reviewer share history could not be read (${input.sharedReviewersError || 'database access is not configured'}). Apply supabase/migrations/202611300001_achievement_progress_tracking.sql, then reload.`,
      ),
    'clinical-ward-rph': input.practiceSessionsAvailable
      ? trackedProgress(
        'clinical-ward-rph',
        clinicalQuizCount,
        `${Math.min(clinicalQuizCount, 5)} / 5 completed quizzes at 85% or higher under Pharmacology or Clinical Pharmacy.`,
      )
      : unavailableProgress(
        `Practice session history could not be read (${input.practiceSessionsError || 'database access is not configured'}). Apply supabase/migrations/202611300001_achievement_progress_tracking.sql, then reload.`,
      ),
    'zero-defect-qa': trackedProgress(
      'zero-defect-qa',
      correctQualityQuestionIds.size,
      `${Math.min(correctQualityQuestionIds.size, 50)} / 50 distinct QC, QA, analysis, or manufacturing questions correct.`,
    ),
    'cum-laude-grind': trackedProgress(
      'cum-laude-grind',
      streakDays,
      `${Math.min(streakDays, 30)} / 30 consecutive study days. Roadmap completion history is not recorded.`,
    ),
    'panunumpa-ready': passedPhleExam
      ? trackedProgress('panunumpa-ready', 1, 'A submitted 100-item PhLE simulation met the overall and module score targets.')
      : trackedProgress('panunumpa-ready', 0, 'Pass a submitted 100-item PhLE simulation with ≥75% overall and ≥50% in every module.'),
    'future-topnotcher': trackedProgress(
      'future-topnotcher',
      masteredCards,
      `${Math.min(masteredCards, 1000)} / 1,000 flashcards with 3+ reviews and a latest recall rating of 4 or higher.`,
    ),
  }
}
