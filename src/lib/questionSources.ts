import type { SourceCitation, SourceSection } from '@/types'

const SECTION_SIZE = 4000
const SOURCE_BUDGET = 30000

/** Sections are assigned by the app, never by the question-generating model. */
export function sectionSourceText(text: string, page?: number): SourceSection[] {
  const sections: SourceSection[] = []
  for (let start = 0; start < text.length; start += SECTION_SIZE - 300) {
    const excerpt = text.slice(start, start + SECTION_SIZE).trim()
    if (!excerpt) continue
    const index = sections.length + 1
    sections.push({
      id: page ? `pdf-${page}-${index}` : `section-${index}`,
      label: page ? `PDF page ${page}${text.length > SECTION_SIZE ? ` · Part ${index}` : ''}` : `Section ${index}`,
      text: excerpt,
      ...(page ? { page } : {}),
    })
    if (start + SECTION_SIZE >= text.length) break
  }
  return sections
}

/** Validate against precisely the sections sent to the model, including truncation. */
export function prepareSourceSections(text?: string, saved?: SourceSection[] | null): SourceSection[] {
  const sections = saved?.length ? saved : sectionSourceText(text || '')
  let remaining = SOURCE_BUDGET
  const seen = new Set<string>()
  return sections.flatMap(section => {
    if (remaining <= 0 || seen.has(section.id)) return []
    seen.add(section.id)
    const excerpt = section.text.slice(0, remaining).trim()
    remaining -= excerpt.length
    return excerpt ? [{ ...section, text: excerpt }] : []
  })
}

function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

/** This checks provenance only, NOT whether a passage supports a correct answer. */
export function validateSourceCitations(value: unknown, sections: SourceSection[]): SourceCitation[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  return value.slice(0, 5).flatMap(entry => {
    if (!entry || typeof entry !== 'object') return []
    const { sourceSectionId, sourceQuote } = entry as Record<string, unknown>
    if (typeof sourceSectionId !== 'string' || typeof sourceQuote !== 'string') return []
    const section = sections.find(candidate => candidate.id === sourceSectionId)
    const quote = normalizeWhitespace(sourceQuote)
    if (!section || quote.length < 20 || quote.length > 2000 || !normalizeWhitespace(section.text).includes(quote)) return []
    const key = `${section.id}:${quote}`
    if (seen.has(key)) return []
    seen.add(key)
    return [{ sectionId: section.id, label: section.label, quote, ...(section.page ? { page: section.page } : {}) }]
  })
}
