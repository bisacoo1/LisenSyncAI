import type { PracticeItem, PracticeType } from '../../src/types'
import type { OfflineReviewer } from '../../src/lib/offline'

export function practiceItem(type: PracticeType = 'mcq', overrides: Partial<PracticeItem> = {}): PracticeItem {
  const content: Record<PracticeType, Pick<PracticeItem, 'question' | 'answer'>> = {
    mcq: { question: { stem: 'Which elimination kinetics apply?', options: ['First-order', 'Zero-order', 'Neither', 'Unknown'] }, answer: { correctIndex: 0 } },
    diagnosis: { question: { scenario: 'A saved clinical scenario.', prompt: 'Identify the drug.' }, answer: { expected: 'aspirin', acceptable: ['acetylsalicylic acid'] } },
    identification: { question: { scenario: 'A saved drug description.', prompt: 'Name the drug.' }, answer: { expected: 'aspirin', acceptable: ['acetylsalicylic acid'] } },
    enumeration: { question: { prompt: 'List two groups.' }, answer: { items: ['alpha', 'beta'] } },
    sequence: { question: { prompt: 'Arrange the dispensing steps.', items: ['Dispense', 'Verify'] }, answer: { order: ['Verify', 'Dispense'] } },
    calculation: { question: { stem: 'Calculate the volume.', formula: 'volume = mass / concentration', resultUnit: 'mL' }, answer: { value: 1.005, precision: 2 } },
    flashcard_drill: { question: { stem: 'Recall the drug name.' }, answer: { expected: 'aspirin' } },
  }
  return { id: `item-${type}`, material_id: 'downloaded-1', board_program: 'pharmacy', subject: 'Pharmacology', type, ...content[type], rationale: 'Saved explanation from the downloaded deck.', ...overrides }
}

export function offlineReviewer(overrides: Partial<OfflineReviewer> = {}): OfflineReviewer {
  return {
    id: 'downloaded-1', title: 'Downloaded pharmacology', subject: 'Pharmacology', folderName: 'Semester one',
    sourceFilename: 'lecture.pdf', mimeType: 'application/pdf', fileSize: null, hasFile: false,
    flashcardCount: 2, practiceCount: 7, downloadedAt: '2026-12-01T00:00:00Z',
    fileBlob: null, extractedText: 'Locally saved lecture text.',
    flashcards: [
      { id: 'card-1', material_id: 'downloaded-1', board_program: 'pharmacy', subject: 'Pharmacology', front: 'First card prompt', back: 'First saved answer' },
      { id: 'card-2', material_id: 'downloaded-1', board_program: 'pharmacy', subject: 'Pharmacology', front: 'Second card prompt', back: 'Second saved answer' },
    ],
    practiceItems: (['mcq', 'diagnosis', 'identification', 'enumeration', 'sequence', 'calculation', 'flashcard_drill'] as PracticeType[]).map(type => practiceItem(type)),
    ...overrides,
  }
}
