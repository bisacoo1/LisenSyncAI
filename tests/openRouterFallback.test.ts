import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('OpenRouter AI fallback', () => {
  it('tries configured models in order after Gemini fails for text-only generation', async () => {
    vi.stubEnv('VITE_GEMINI_API_KEY', 'gemini-test-key')
    vi.stubEnv('VITE_OPENROUTER_API_KEY', 'openrouter-test-key')
    vi.stubEnv(
      'VITE_OPENROUTER_MODELS',
      'baidu/ernie-5.5-flash-preview,particle-ai/particle-1,recursive/flint-v1.0',
    )
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('generativelanguage.googleapis.com')) {
        return { ok: false, status: 404, text: async () => 'Model unavailable' }
      }

      const request = JSON.parse(String(init?.body)) as { model: string; messages: { content: string }[] }
      if (request.model !== 'recursive/flint-v1.0') {
        return { ok: false, status: 429, text: async () => 'Rate limited' }
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{ message: { content: '[{"front":"Question","back":"Answer"}]' } }],
        }),
      }
    })
    vi.stubGlobal('fetch', fetchMock)
    const { generateFlashcardsFromFile } = await import('../src/lib/ai')

    const cards = await generateFlashcardsFromFile({
      documentText: 'Study material text',
      subject: 'Pharmacology',
      program: 'pharmacy',
      track: 'course',
    })

    expect(cards).toEqual([{ front: 'Question', back: 'Answer' }])
    const openRouterCalls = fetchMock.mock.calls.filter(([url]) => String(url).includes('openrouter.ai'))
    expect(openRouterCalls.map(([, init]) => JSON.parse(String(init?.body)).model)).toEqual([
      'baidu/ernie-5.5-flash-preview',
      'particle-ai/particle-1',
      'recursive/flint-v1.0',
    ])
    expect(JSON.parse(String(openRouterCalls[0][1]?.body)).messages[0].content).toContain('Study material text')
  })

  it('does not send binary document data to text-only OpenRouter models', async () => {
    vi.stubEnv('VITE_GEMINI_API_KEY', 'gemini-test-key')
    vi.stubEnv('VITE_OPENROUTER_API_KEY', 'openrouter-test-key')
    vi.stubEnv('VITE_OPENROUTER_MODELS', 'recursive/flint-v1.0')
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      text: async () => 'Model unavailable',
    })
    vi.stubGlobal('fetch', fetchMock)
    const { generateFlashcardsFromFile } = await import('../src/lib/ai')

    await expect(generateFlashcardsFromFile({
      inlineData: 'AQID',
      mimeType: 'application/pdf',
      subject: 'Pharmacology',
      program: 'pharmacy',
    })).rejects.toThrow('Gemini request failed')
    expect(fetchMock.mock.calls.every(([url]) => String(url).includes('generativelanguage.googleapis.com'))).toBe(true)
  })
})
