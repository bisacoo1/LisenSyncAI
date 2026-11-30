import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('reader assistant context', () => {
  it('uses coursework framing instead of board-exam framing in course mode', async () => {
    vi.stubEnv('VITE_GEMINI_API_KEY', 'test-key')
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ candidates: [{ content: { parts: [{ text: 'A course explanation.' }] } }] }),
    })
    vi.stubGlobal('fetch', fetchMock)
    const { explainText } = await import('../src/lib/ai')

    await explainText({
      selectedText: 'Drug discovery and development',
      program: 'pharmacy',
      track: 'course',
      subject: 'Pharmaceutical Sciences',
    })

    const body = JSON.parse(fetchMock.mock.calls[0][1].body)
    const prompt = body.contents[0].parts[0].text
    expect(prompt).toContain('BS Pharmacy coursework tutor')
    expect(prompt).not.toContain('board exam reviewer')
  })

  it('sends the document, question and recent conversation to the model', async () => {
    vi.stubEnv('VITE_GEMINI_API_KEY', 'test-key')
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ candidates: [{ content: { parts: [{ text: 'An answer' }] } }] }),
    })
    vi.stubGlobal('fetch', fetchMock)
    const { explainText } = await import('../src/lib/ai')
    const result = await explainText({
      selectedText: 'A document excerpt',
      followUp: 'Why does that matter?',
      history: [{ role: 'user', content: 'What is it?' }, { role: 'assistant', content: 'A concept.' }],
      program: 'pharmacy',
      subject: 'Pharmacology',
    })
    const body = JSON.parse(fetchMock.mock.calls[0][1].body)
    const prompt = body.contents[0].parts[0].text
    expect(prompt).toContain('A document excerpt')
    expect(prompt).toContain('Student: What is it?')
    expect(prompt).toContain('Tutor: A concept.')
    expect(prompt).toContain('Student: Why does that matter?')
    expect(result.explanation).toBe('An answer')
  })

  it('keeps study-mode explanations concise and plain text', async () => {
    vi.stubEnv('VITE_GEMINI_API_KEY', 'test-key')
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [{
          content: { parts: [{ text: 'Short answer.' }] },
          groundingMetadata: {
            groundingChunks: [
              { web: { uri: 'https://pubmed.ncbi.nlm.nih.gov/12345678/', title: 'PubMed study' } },
              { web: { uri: 'javascript:alert(1)', title: 'Invalid source' } },
            ],
            searchEntryPoint: { renderedContent: '<div>Search suggestions</div>' },
          },
        }],
      }),
    })
    vi.stubGlobal('fetch', fetchMock)
    const { explainText } = await import('../src/lib/ai')

    const initialResult = await explainText({
      selectedText: 'Question, choices, and rationale',
      documentText: 'Explanation from the uploaded study document.',
      documentTitle: 'Pharmaceutics Reviewer',
      program: 'pharmacy',
      subject: 'Pharmaceutics',
      concise: true,
      googleSearch: true,
    })
    await explainText({
      selectedText: 'Question, choices, and rationale',
      documentText: 'Explanation from the uploaded study document.',
      documentTitle: 'Pharmaceutics Reviewer',
      followUp: 'Why?',
      program: 'pharmacy',
      subject: 'Pharmaceutics',
      concise: true,
      googleSearch: true,
    })

    const initialRequest = JSON.parse(fetchMock.mock.calls[0][1].body)
    const followUpRequest = JSON.parse(fetchMock.mock.calls[1][1].body)
    expect(initialRequest.contents[0].parts[0].text).toContain('Do not repeat, paraphrase, or summarize the answer or rationale.')
    expect(initialRequest.contents[0].parts[0].text).toContain('no more than 45 words')
    expect(initialRequest.contents[0].parts[0].text).toContain('No greeting, headings, lists, hashtags, Markdown')
    expect(initialRequest.contents[0].parts[0].text).toContain('Explanation from the uploaded study document.')
    expect(initialRequest.contents[0].parts[0].text).toContain('Prefer peer-reviewed pharmacy or biomedical studies')
    expect(initialRequest.tools).toEqual([{ google_search: {} }])
    expect(initialRequest.generationConfig.maxOutputTokens).toBe(90)
    expect(followUpRequest.generationConfig.maxOutputTokens).toBe(100)
    expect(initialResult.references).toEqual([{
      title: 'PubMed study',
      url: 'https://pubmed.ncbi.nlm.nih.gov/12345678/',
    }])
    expect(initialResult.searchSuggestions).toBe('<div>Search suggestions</div>')
  })
})
