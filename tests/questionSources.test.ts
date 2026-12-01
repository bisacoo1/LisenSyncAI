import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { prepareSourceSections, sectionSourceText, validateSourceCitations } from '../src/lib/questionSources'

const passage = 'Drug elimination follows first-order kinetics under these conditions.'
const sections = sectionSourceText(passage, 12)

function candidate(sourceQuote = passage, sourceSectionId = sections[0].id) {
  return { sourceSectionId, sourceQuote }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('question source provenance', () => {
  it('uses app-assigned PDF locations, not AI-supplied labels or page numbers', () => {
    expect(validateSourceCitations([{ ...candidate(), label: 'Page 999', page: 999 }], sections)).toEqual([
      { sectionId: 'pdf-12-1', label: 'PDF page 12', page: 12, quote: passage },
    ])
  })

  it('accepts whitespace differences but rejects changed clinical content and invented IDs', () => {
    expect(validateSourceCitations([candidate(passage.replace('follows ', 'follows\n  '))], sections)).toHaveLength(1)
    expect(validateSourceCitations([candidate(passage.replace('first-order', 'zero-order'))], sections)).toEqual([])
    expect(validateSourceCitations([candidate(passage, 'pdf-999-1')], sections)).toEqual([])
    expect(validateSourceCitations([candidate(passage.toLowerCase())], sections)).toEqual([])
  })

  it('drops malformed, empty, excessive, and duplicate evidence safely', () => {
    for (const input of [null, {}, 'bad', [null, {}, { sourceSectionId: 2, sourceQuote: passage }], [candidate('Drug')]]) {
      expect(validateSourceCitations(input, sections)).toEqual([])
    }
    expect(validateSourceCitations([candidate(), candidate()], sections)).toHaveLength(1)
    expect(validateSourceCitations([candidate('a'.repeat(2001))], sectionSourceText('a'.repeat(3000)))).toEqual([])
  })

  it('uses section numbers, never guessed page numbers, for unpaginated and legacy text', () => {
    const result = prepareSourceSections(passage)
    expect(result).toEqual([{ id: 'section-1', label: 'Section 1', text: passage }])
    expect(result[0]).not.toHaveProperty('page')
    expect(prepareSourceSections()).toEqual([])
  })

  it('validates only against the exact bounded context supplied to generation', () => {
    const text = 'a'.repeat(31000) + passage
    const context = prepareSourceSections(text)
    expect(context.reduce((sum, section) => sum + section.text.length, 0)).toBeLessThanOrEqual(30000)
    expect(validateSourceCitations(context.map(section => candidate(passage, section.id)), context)).toEqual([])
    expect(prepareSourceSections('', [...sections, ...sections])).toHaveLength(1)
  })

  it('preserves actual PDF page indexes even when preceding pages contain no text', async () => {
    const destroy = vi.fn()
    vi.stubGlobal('window', { pdfjsLib: {
      getDocument: () => ({ promise: Promise.resolve({
        numPages: 2,
        getPage: async (page: number) => ({ getTextContent: async () => ({ items: [{ str: page === 2 ? passage : '' }] }) }),
        destroy,
      }) }),
    } })
    const { extractSectionsFromPdf } = await import('../src/lib/pdf')
    const result = await extractSectionsFromPdf({ arrayBuffer: async () => new ArrayBuffer(0) } as File)
    expect(result).toEqual(sectionSourceText(passage, 2))
    expect(destroy).toHaveBeenCalledOnce()
  })

  it('keeps validated citations through generation and strips hallucinated quotes', async () => {
    vi.stubEnv('VITE_GEMINI_API_KEY', 'test-key')
    const item = {
      question: { stem: 'Which kinetics apply?', options: ['First-order', 'Zero-order', 'Neither', 'Unknown'] },
      answer: { correctIndex: 0 }, rationale: 'The material describes first-order kinetics.',
      source_citations: [candidate(), candidate('An invented assertion not present in the material.')],
    }
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({
      candidates: [{ content: { parts: [{ text: JSON.stringify([item]) }] } }],
    }) })
    vi.stubGlobal('fetch', fetchMock)
    const { generatePracticeItemsFromFile } = await import('../src/lib/ai')
    const result = await generatePracticeItemsFromFile({
      documentText: passage, sourceSections: sections, subject: 'Pharmacology', program: 'pharmacy', type: 'mcq',
    })
    expect(result[0].source_citations).toEqual(validateSourceCitations([candidate()], sections))
    const body = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(body.contents[0].parts[0].text).toContain('pdf-12-1')
    expect(body.contents[0].parts[1].text).toContain('source_citations')
  })

  it('keeps source evidence out of reviewer sharing and invalidates it when content is edited', () => {
    const sharing = readFileSync('supabase/migrations/202611300004_subject_track_isolation.sql', 'utf8')
    const copy = sharing.slice(sharing.indexOf('  insert into public.review_materials('), sharing.indexOf('  insert into public.reviewer_shares('))
    expect(copy).not.toContain('source_sections')
    expect(copy).not.toContain('source_citations')
    const migration = readFileSync('supabase/migrations/202612010001_question_sources.sql', 'utf8')
    expect(migration).toContain('new.source_citations := null')
    for (const field of ['question', 'answer', 'rationale', 'material_id']) {
      expect(migration).toContain(`new.${field} is distinct from old.${field}`)
    }
    const practice = readFileSync('src/pages/PracticePage.tsx', 'utf8')
    expect(practice.match(/\{feedback && <QuestionSourcePanel key=\{current.id\} item=\{current\} \/>\}/g)).toHaveLength(6)
  })
})
