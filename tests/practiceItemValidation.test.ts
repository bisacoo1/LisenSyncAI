import { describe, expect, it } from 'vitest'
import {
  getEnumerationPromptCount,
  validateGeneratedPhLEModule,
  validateGeneratedPracticeItems,
} from '../src/lib/practiceItemValidation'

describe('validateGeneratedPracticeItems', () => {
  it('accepts a complete MCQ and attaches trusted request metadata', () => {
    const [item] = validateGeneratedPracticeItems([{
      type: 'mcq',
      question: { stem: 'Which option?', options: ['A', 'B', 'C', 'D'] },
      answer: { correctIndex: 2 },
      rationale: 'Because C.',
    }], 'mcq', 'Pharmaceutics', 'pharmacy')

    expect(item).toMatchObject({
      type: 'mcq',
      subject: 'Pharmaceutics',
      board_program: 'pharmacy',
      answer: { correctIndex: 2 },
    })
  })

  it('rejects invalid MCQ indices and malformed sequence permutations', () => {
    expect(() => validateGeneratedPracticeItems([{
      question: { stem: 'Which option?', options: ['A', 'B', 'C', 'D'] },
      answer: { correctIndex: 4 },
    }], 'mcq', 'Pharmaceutics', 'pharmacy')).toThrow(/invalid mcq item at position 1/)

    expect(() => validateGeneratedPracticeItems([{
      question: { prompt: 'Order these', items: ['Mix', 'Heat', 'Cool'] },
      answer: { order: ['Mix', 'Heat', 'Mix'] },
    }], 'sequence', 'Pharmaceutics', 'pharmacy')).toThrow(/invalid sequence item at position 1/)
  })

  it('rejects empty or incomplete generated collections instead of silently saving them', () => {
    expect(() => validateGeneratedPracticeItems([], 'diagnosis', 'Pharmacy', 'pharmacy')).toThrow(/did not return any practice items/)
    expect(() => validateGeneratedPracticeItems([{
      question: { scenario: 'A case', prompt: 'Identify the drug.' },
      answer: { expected: '' },
    }], 'diagnosis', 'Pharmacy', 'pharmacy')).toThrow(/question or answer fields are missing/)
  })

  it('rejects enumeration lists with duplicate answers', () => {
    expect(() => validateGeneratedPracticeItems([{
      question: { prompt: 'List the examples.' },
      answer: { items: ['Example A', 'Example A'] },
    }], 'enumeration', 'Pharmacy', 'pharmacy')).toThrow(/invalid enumeration item/)
  })

  it('keeps explicit enumeration counts consistent with the answer key', () => {
    expect(getEnumerationPromptCount('Enumerate the five rate-limiting steps.')).toBe(5)
    expect(getEnumerationPromptCount('List the relevant examples.')).toBeNull()
    expect(() => validateGeneratedPracticeItems([{
      question: { prompt: 'Enumerate the five rate-limiting steps.' },
      answer: { items: ['Step A', 'Step B'] },
    }], 'enumeration', 'Pharmacy', 'pharmacy')).toThrow(/prompt requests 5 items but answer contains 2/)
  })

  it('accepts calculation items with a finite numeric answer, precision, formula, and rationale', () => {
    const [item] = validateGeneratedPracticeItems([{
      question: {
        stem: 'Calculate the dose volume for the stated concentration.',
        formula: 'Volume = dose ÷ concentration',
        resultUnit: 'mL',
      },
      answer: { value: 2.5, precision: 1 },
      rationale: 'Divide the prescribed dose by the concentration to obtain 2.5 mL.',
    }], 'calculation', 'Pharmaceutics', 'pharmacy')

    expect(item).toMatchObject({
      type: 'calculation',
      answer: { value: 2.5, precision: 1 },
      question: { resultUnit: 'mL' },
    })
  })

  it('rejects invalid calculation answer precision and permits no items when the source has no solvable calculation', () => {
    expect(() => validateGeneratedPracticeItems([{
      question: { stem: 'Calculate the result.', formula: 'a ÷ b', resultUnit: 'mL' },
      answer: { value: 2, precision: 7 },
      rationale: 'Calculate the result.',
    }], 'calculation', 'Pharmaceutics', 'pharmacy')).toThrow(/invalid calculation item/)
    expect(validateGeneratedPracticeItems([], 'calculation', 'Pharmaceutics', 'pharmacy')).toEqual([])
  })

  it('accepts only a module name present in the PhLE syllabus', () => {
    const modules = ['Pharmaceutical Chemistry', 'Pharmaceutics']
    expect(validateGeneratedPhLEModule({ module: 'pharmaceutics' }, modules)).toBe('Pharmaceutics')
    expect(() => validateGeneratedPhLEModule({ module: 'Pharmacology' }, modules)).toThrow(/valid PhLE module tag/)
  })
})
