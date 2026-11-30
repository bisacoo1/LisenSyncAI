import type { MockExam, MockExamItem } from '@/types'

export interface MockSubjectPerformance {
  subject: string
  correct: number
  total: number
  percent: number
}

export function selectLatestScoredMockExam(exams: MockExam[]): MockExam | null {
  return exams
    .filter(exam => exam.status === 'submitted' && exam.score != null && Number.isFinite(exam.score))
    .slice()
    .sort((a, b) => (b.submitted_at || b.started_at).localeCompare(a.submitted_at || a.started_at))[0] || null
}

export function computeMockSubjectPerformance(
  items: Pick<MockExamItem, 'subject' | 'is_correct'>[]
): MockSubjectPerformance[] {
  const performance = new Map<string, { correct: number; total: number }>()

  for (const item of items) {
    if (typeof item.is_correct !== 'boolean') continue
    const result = performance.get(item.subject) || { correct: 0, total: 0 }
    result.total += 1
    if (item.is_correct) result.correct += 1
    performance.set(item.subject, result)
  }

  return [...performance.entries()]
    .map(([subject, result]) => ({
      subject,
      ...result,
      percent: Math.round((result.correct / result.total) * 1000) / 10,
    }))
    .sort((a, b) => a.percent - b.percent || a.subject.localeCompare(b.subject))
}
