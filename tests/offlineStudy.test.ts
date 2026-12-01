import { describe, expect, it } from 'vitest'
import { getOfflineStudyContent, gradeOfflineAnswer, offlineAnswerText } from '../src/lib/offlineStudy'
import { offlineReviewer, practiceItem } from './fixtures/offlineReviewer'

describe('local offline study content and grading', () => {
  it('uses only saved valid content and rejects malformed cached questions', () => {
    const reviewer = offlineReviewer()
    reviewer.practiceItems.push(practiceItem('mcq', { answer: { correctIndex: 99 } }))
    reviewer.flashcards.push({ ...reviewer.flashcards[0], front: '' })
    const content = getOfflineStudyContent(reviewer)
    expect(content.cards).toHaveLength(2)
    expect(content.items).toHaveLength(7)
    expect(content.unavailable).toBe(2)
  })
  it('grades choices without accepting an unanswered question', () => {
    const item = practiceItem()
    expect(gradeOfflineAnswer(item, { selected: 0 })).toBe(true)
    expect(gradeOfflineAnswer(item, { selected: 1 })).toBe(false)
    expect(gradeOfflineAnswer(item, {})).toBe(false)
  })
  it.each(['diagnosis', 'identification', 'flashcard_drill'] as const)('uses exact normalized answers for %s', type => {
    const item = practiceItem(type)
    expect(gradeOfflineAnswer(item, { text: ' ASPIRIN ' })).toBe(true)
    expect(gradeOfflineAnswer(item, { text: 'not aspirin' })).toBe(false)
    expect(gradeOfflineAnswer(item, { text: 'asp' })).toBe(false)
    expect(gradeOfflineAnswer(item, { text: '' })).toBe(false)
  })
  it('accepts saved alternatives and requires complete, unique enumeration answers', () => {
    expect(gradeOfflineAnswer(practiceItem('diagnosis'), { text: 'acetylsalicylic acid' })).toBe(true)
    expect(gradeOfflineAnswer(practiceItem('enumeration'), { text: 'beta\nalpha' })).toBe(true)
    expect(gradeOfflineAnswer(practiceItem('enumeration'), { text: 'alpha\nalpha' })).toBe(false)
    expect(gradeOfflineAnswer(practiceItem('enumeration'), { text: 'alpha' })).toBe(false)
  })
  it('requires the correct sequence, not just the right steps', () => {
    const item = practiceItem('sequence')
    expect(gradeOfflineAnswer(item, { order: ['Verify', 'Dispense'] })).toBe(true)
    expect(gradeOfflineAnswer(item, { order: ['Dispense', 'Verify'] })).toBe(false)
  })
  it.each([
    [1.005, 2, '1.01', true], [1.005, 2, '1.00', false], [-1.005, 2, '-1.01', true],
    [2.5, 0, '3', true], [-2.5, 0, '-3', true], [0.0000005, 6, '0.000001', true],
    [0, 2, '-0.001', true], [12.34, 2, '', false], [12.34, 2, 'Infinity', false], [12.34, 2, 'oops', false],
  ])('rounds saved calculation %s at %s places with input %s', (value, precision, input, expected) => {
    expect(gradeOfflineAnswer(practiceItem('calculation', { answer: { value, precision } }), { text: input })).toBe(expected)
  })
  it('formats saved numeric answers with question units and typed answers as plain text', () => {
    expect(offlineAnswerText(practiceItem('calculation', { answer: { value: 12.5, precision: 2 } }))).toBe('12.50 mL')
    expect(offlineAnswerText(practiceItem('calculation'))).toBe('1.01 mL')
    expect(offlineAnswerText(practiceItem('identification'))).toBe('aspirin')
  })
})
