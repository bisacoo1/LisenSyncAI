import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  normalizeTextForSpeech, prefetchMascotSpeech, readQuestionAloud,
  selectMascotVoice, stopMascotVoice, warmupMascotVoice,
} from './mascotVoice'

function voice(name: string, lang = 'en-US', localService = true, isDefault = false): SpeechSynthesisVoice {
  return { name, voiceURI: name, lang, localService, default: isDefault }
}
const mark = voice('Microsoft Mark - English (United States)')
class MockUtterance {
  voice: SpeechSynthesisVoice | null = null
  lang = ''
  rate = 1
  pitch = 1
  volume = 1
  onstart: (() => void) | null = null
  onend: (() => void) | null = null
  onerror: ((event: { error: string }) => void) | null = null
  constructor(public text: string) {}
}
class MockSynthesis extends EventTarget {
  voices: SpeechSynthesisVoice[] = [mark]
  utterances: MockUtterance[] = []
  paused = false
  getVoices = vi.fn(() => this.voices)
  speak = vi.fn((utterance: MockUtterance) => { this.utterances.push(utterance) })
  cancel = vi.fn()
  resume = vi.fn(() => { this.paused = false })
}
let synth: MockSynthesis
const flush = () => vi.advanceTimersByTimeAsync(0)

beforeEach(() => {
  vi.useFakeTimers()
  synth = new MockSynthesis()
  vi.stubGlobal('window', { speechSynthesis: synth })
  vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance)
  vi.stubGlobal('Worker', vi.fn(() => { throw new Error('A speech model must not be loaded') }))
  vi.stubGlobal('fetch', vi.fn(() => { throw new Error('Speech must not download audio') }))
})
afterEach(() => {
  stopMascotVoice()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('native Microsoft Mark speech', () => {
  it('converts medical Roman numerals without changing unrelated words', () => {
    expect(normalizeTextForSpeech('Class I, Type II, Phase III, Stage IV, Grade V, Generation VI, Factor VII, Schedule VIII, Cranial Nerve IX, Receptor X; Chapter II, active, toxicity.'))
      .toBe('Class 1, Type 2, Phase 3, Stage 4, Grade 5, Generation 6, Factor 7, Schedule 8, Cranial Nerve 9, Receptor 10; Chapter II, active, toxicity.')
    expect(normalizeTextForSpeech('Na < 5 mg; dose > 10 mg; ± 2 µg and 3 mcg.'))
      .toBe('Na less than 5 mg; dose greater than 10 mg; plus or minus 2 micrograms and 3 micrograms.')
  })

  it('prefers Mark, including Desktop names, over the default or another local voice', () => {
    const desktop = voice('Microsoft Mark Desktop - English (United States)')
    const david = voice('Microsoft David', 'en-US', true, true)
    expect(selectMascotVoice([david, mark])).toBe(mark)
    expect(selectMascotVoice([david, desktop])).toBe(desktop)
    expect(selectMascotVoice([voice('Microsoft Mark', 'en-US', false), desktop])).toBe(desktop)
  })

  it('falls back to local English before remote voices when Mark is not installed', () => {
    const remote = voice('Online English', 'en-US', false, true)
    const local = voice('Local English', 'en-GB')
    expect(selectMascotVoice([remote, local])).toBe(local)
    expect(selectMascotVoice([remote, voice('Local US')])?.name).toBe('Local US')
    expect(selectMascotVoice([])).toBeUndefined()
  })

  it('submits normalized speech immediately when voices are already available', async () => {
    const playback = readQuestionAloud('Cranial Nerve V < 10 µg')
    await flush()
    expect(synth.speak).toHaveBeenCalledOnce()
    const utterance = synth.utterances[0]
    expect(utterance.text).toBe('Cranial Nerve 5 less than 10 micrograms')
    expect(utterance.voice).toBe(mark)
    expect(utterance.lang).toBe('en-US')
    expect(utterance.rate).toBe(1.11)
    expect(Worker).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
    utterance.onend?.()
    await playback
  })

  it('warms OS voice discovery without generating or downloading any audio', () => {
    warmupMascotVoice()
    prefetchMascotSpeech('Class V')
    expect(synth.getVoices).toHaveBeenCalledTimes(2)
    expect(synth.speak).not.toHaveBeenCalled()
    expect(Worker).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('uses voiceschanged when the browser publishes Mark asynchronously', async () => {
    synth.voices = []
    const remove = vi.spyOn(synth, 'removeEventListener')
    const playback = readQuestionAloud('Hello')
    await flush()
    expect(synth.speak).not.toHaveBeenCalled()
    synth.voices = [mark]
    synth.dispatchEvent(new Event('voiceschanged'))
    await flush()
    expect(synth.utterances[0].voice).toBe(mark)
    expect(remove).toHaveBeenCalledWith('voiceschanged', expect.any(Function))
    synth.utterances[0].onend?.()
    await playback
  })

  it('bounds empty voice discovery to 250ms and then uses the engine default', async () => {
    synth.voices = []
    const playback = readQuestionAloud('Hello')
    await flush()
    await vi.advanceTimersByTimeAsync(249)
    expect(synth.speak).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(synth.utterances[0].voice).toBeNull()
    expect(synth.utterances[0].lang).toBe('en-US')
    synth.utterances[0].onend?.()
    await playback
  })

  it('discovers Mark on subsequent reads if it was not available initially', async () => {
    synth.voices = [voice('Local English')]
    const first = readQuestionAloud('First')
    await flush()
    synth.utterances[0].onend?.()
    await first
    synth.voices.push(mark)
    const second = readQuestionAloud('Second')
    await flush()
    expect(synth.utterances[1].voice).toBe(mark)
    synth.utterances[1].onend?.()
    await second
  })

  it('fires loading, actual-start, and end callbacks only once', async () => {
    const end = vi.fn(), loading = vi.fn(), start = vi.fn()
    const playback = readQuestionAloud('Hello', end, loading, start)
    await flush()
    expect(loading.mock.calls).toEqual([[true]])
    expect(start).not.toHaveBeenCalled()
    synth.utterances[0].onstart?.()
    synth.utterances[0].onstart?.()
    expect(loading.mock.calls).toEqual([[true], [false]])
    expect(start).toHaveBeenCalledOnce()
    const staleEnd = synth.utterances[0].onend
    staleEnd?.()
    staleEnd?.()
    await playback
    expect(end).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('queues utterances without interrupting current speech', async () => {
    const first = readQuestionAloud('First question')
    const second = readQuestionAloud('Next question')
    await flush()
    expect(synth.utterances).toHaveLength(1)
    synth.utterances[0].onend?.()
    await first
    await flush()
    expect(synth.utterances).toHaveLength(2)
    synth.utterances[1].onend?.()
    await second
  })

  it('stops active speech, drops old queued reads, and allows a new read', async () => {
    const end = vi.fn()
    const first = readQuestionAloud('First', end)
    const skipped = readQuestionAloud('Must not play')
    await flush()
    const staleEnd = synth.utterances[0].onend
    stopMascotVoice()
    const next = readQuestionAloud('New question')
    await flush()
    expect(synth.utterances.map(item => item.text)).toEqual(['First', 'New question'])
    staleEnd?.()
    expect(end).toHaveBeenCalledOnce()
    synth.utterances[1].onend?.()
    await Promise.all([first, skipped, next])
    expect(synth.cancel).toHaveBeenCalled()
  })

  it('cancels pending voice discovery without late playback or leaked listeners', async () => {
    synth.voices = []
    const end = vi.fn()
    const remove = vi.spyOn(synth, 'removeEventListener')
    const playback = readQuestionAloud('Canceled', end)
    await flush()
    stopMascotVoice()
    synth.voices = [mark]
    synth.dispatchEvent(new Event('voiceschanged'))
    await flush()
    await playback
    expect(end).toHaveBeenCalledOnce()
    expect(synth.speak).not.toHaveBeenCalled()
    expect(remove).toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('reports blocked audio and releases the queue for another attempt', async () => {
    const end = vi.fn(), loading = vi.fn()
    const playback = readQuestionAloud('Blocked', end, loading)
    const rejected = expect(playback).rejects.toThrow('blocked by the browser')
    await flush()
    synth.utterances[0].onerror?.({ error: 'not-allowed' })
    await rejected
    expect(end).toHaveBeenCalledOnce()
    expect(loading.mock.calls).toEqual([[true], [false]])
    const next = readQuestionAloud('Try again')
    await flush()
    synth.utterances[1].onend?.()
    await next
  })

  it('does not leave loading stuck if voice enumeration fails', async () => {
    synth.getVoices.mockImplementation(() => { throw new Error('Voice access failed') })
    const end = vi.fn(), loading = vi.fn()
    const playback = readQuestionAloud('Hello', end, loading)
    const rejected = expect(playback).rejects.toThrow('Voice access failed')
    await flush()
    await rejected
    expect(end).toHaveBeenCalledOnce()
    expect(loading.mock.calls).toEqual([[true], [false]])
  })

  it('handles synchronous speech errors and engines that never start', async () => {
    synth.speak.mockImplementationOnce(() => { throw new Error('Device failed') })
    const first = readQuestionAloud('Hello')
    const firstRejected = expect(first).rejects.toThrow('Device failed')
    await flush()
    await firstRejected
    expect(vi.getTimerCount()).toBe(0)
    const second = readQuestionAloud('Retry')
    const secondRejected = expect(second).rejects.toThrow('Speech did not start')
    await flush()
    await vi.advanceTimersByTimeAsync(3000)
    await secondRejected
    expect(synth.cancel).toHaveBeenCalled()
  })

  it('resumes a paused engine and does not synthesize empty text', async () => {
    synth.paused = true
    const playback = readQuestionAloud('Hello')
    await flush()
    expect(synth.resume).toHaveBeenCalledOnce()
    synth.utterances[0].onend?.()
    await playback
    const end = vi.fn()
    await readQuestionAloud('   ', end)
    expect(end).toHaveBeenCalledOnce()
    expect(synth.utterances).toHaveLength(1)
  })

  it('reports an unsupported browser without starting a worker fallback', async () => {
    vi.stubGlobal('window', {})
    const end = vi.fn()
    await expect(readQuestionAloud('Hello', end)).rejects.toThrow('unavailable in this browser')
    expect(end).toHaveBeenCalledOnce()
    expect(Worker).not.toHaveBeenCalled()
  })
})
