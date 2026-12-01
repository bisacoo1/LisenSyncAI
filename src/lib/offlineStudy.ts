import type { PracticeItem, PracticeType, CalculationAnswer, DiagnosisAnswer, EnumerationAnswer, McqAnswer, SequenceAnswer, CalculationQuestion } from '@/types'
import type { OfflineReviewer } from './offline'
import { checkDiagnosis, checkEnumeration, checkSequence } from './analytics'
import { validateGeneratedPracticeItems } from './practiceItemValidation'

export type OfflineStudyMode = 'flashcards' | PracticeType
export const OFFLINE_STUDY_MODES = [
  { type: 'flashcards', title: 'Study Mode', description: 'Reveal flashcards and rate your recall.', icon: 'book-open' },
  { type: 'mcq', title: 'Exam Mode', description: 'Choose an answer and review the explanation.', icon: 'file-text' },
  { type: 'calculation', title: 'Calculations', description: 'Solve a numeric pharmacy problem.', icon: 'calculator' },
  { type: 'identification', title: 'Identification', description: 'Recall a term or concept from memory.', icon: 'search' },
  { type: 'enumeration', title: 'Enumeration', description: 'Recall all the items in a list.', icon: 'list-checks' },
  { type: 'diagnosis', title: 'Diagnosis', description: 'Interpret a saved scenario.', icon: 'brain' },
  { type: 'sequence', title: 'Sequence', description: 'Arrange steps in the correct order.', icon: 'chevron-up-down' },
  { type: 'flashcard_drill', title: 'Recall drills', description: 'Type an answer from memory.', icon: 'target' },
] as const

/** Old or incomplete downloads must not produce broken sessions or false scores. */
export function getOfflineStudyContent(reviewer: Pick<OfflineReviewer, 'flashcards' | 'practiceItems'>) {
  const cards = reviewer.flashcards.filter(card => card && typeof card.front === 'string' && card.front.trim() && typeof card.back === 'string' && card.back.trim())
  const items = reviewer.practiceItems.filter(item => {
    if (!item || !OFFLINE_STUDY_MODES.some(mode => mode.type === item.type)) return false
    try {
      validateGeneratedPracticeItems([item], item.type, item.subject, item.board_program)
      return true
    } catch { return false }
  })
  return { cards, items, unavailable: reviewer.flashcards.length + reviewer.practiceItems.length - cards.length - items.length }
}

// Round decimal number strings as PostgreSQL numeric does (ties away from zero),
// avoiding binary floating-point boundary errors such as 1.005 at two places.
function roundedKey(value: number, precision: number): string {
  const [coefficient, exponent = '0'] = Math.abs(value).toString().split('e')
  const [whole, fraction = ''] = coefficient.split('.')
  const digits = BigInt(whole + fraction)
  const shift = Number(exponent) - fraction.length + precision
  const divisor = shift < 0 ? 10n ** BigInt(-shift) : 1n
  const rounded = shift < 0 ? (digits + divisor / 2n) / divisor : digits * 10n ** BigInt(shift)
  return `${value < 0 && rounded !== 0n ? '-' : ''}${rounded}`
}

function formatCalculation(value: number, precision: number): string {
  const key = roundedKey(value, precision)
  if (!precision) return key
  const sign = key.startsWith('-') ? '-' : ''
  const digits = key.replace(/^-/, '').padStart(precision + 1, '0')
  return `${sign}${digits.slice(0, -precision)}.${digits.slice(-precision)}`
}

export type OfflineResponse = { selected?: number; text?: string; order?: string[] }
export function gradeOfflineAnswer(item: PracticeItem, response: OfflineResponse): boolean {
  switch (item.type) {
    case 'mcq': return response.selected === (item.answer as McqAnswer).correctIndex
    case 'sequence': return checkSequence(response.order || [], (item.answer as SequenceAnswer).order)
    case 'enumeration': return checkEnumeration(response.text || '', (item.answer as EnumerationAnswer).items)
    case 'calculation': {
      const answer = item.answer as CalculationAnswer
      const value = Number(response.text)
      return Boolean(response.text?.trim()) && Number.isFinite(value) && Number.isFinite(answer.value)
        && Number.isInteger(answer.precision) && answer.precision >= 0 && answer.precision <= 6
        && roundedKey(value, answer.precision) === roundedKey(answer.value, answer.precision)
    }
    default: {
      const answer = item.answer as DiagnosisAnswer
      return checkDiagnosis(response.text || '', answer.expected, answer.acceptable)
    }
  }
}

export function offlineAnswerText(item: PracticeItem): string {
  const answer = item.answer as Record<string, unknown>
  switch (item.type) {
    case 'mcq': return (item.question as { options: string[] }).options[(item.answer as McqAnswer).correctIndex]
    case 'sequence': return (item.answer as SequenceAnswer).order.join(' → ')
    case 'enumeration': return (item.answer as EnumerationAnswer).items.join(' · ')
    case 'calculation': return `${formatCalculation((item.answer as CalculationAnswer).value, (item.answer as CalculationAnswer).precision)} ${(item.question as CalculationQuestion).resultUnit}`
    default: return String(answer.expected || '')
  }
}
