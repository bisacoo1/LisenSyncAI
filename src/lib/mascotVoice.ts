type LoadingChange = (loading: boolean) => void

const ROMAN_TO_ARABIC: Record<string, string> = {
  I: '1', II: '2', III: '3', IV: '4', V: '5',
  VI: '6', VII: '7', VIII: '8', IX: '9', X: '10',
}

export function normalizeTextForSpeech(text: string): string {
  return text
    .replace(
      /\b(Cranial\s+Nerve|Phase|Type|Class|Stage|Grade|Generation|Factor|Schedule|Receptor)\s+(VIII|VII|VI|IV|III|II|IX|X|V|I)\b/gi,
      (_match, term: string, numeral: string) => `${term} ${ROMAN_TO_ARABIC[numeral.toUpperCase()]}`,
    )
    .replace(/</g, ' less than ')
    .replace(/>/g, ' greater than ')
    .replace(/±/g, ' plus or minus ')
    .replace(/(?:µg|mcg)/gi, ' micrograms ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Windows exposes Mark under both Desktop and non-Desktop display names. */
export function selectMascotVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | undefined {
  const isMark = (voice: SpeechSynthesisVoice) => /\bmicrosoft\s+mark\b/i.test(`${voice.name} ${voice.voiceURI}`)
  const english = (voice: SpeechSynthesisVoice) => /^en(?:[-_]|$)/i.test(voice.lang)
  const usEnglish = (voice: SpeechSynthesisVoice) => /^en[-_]US$/i.test(voice.lang)
  return voices.find(voice => isMark(voice) && voice.localService)
    || voices.find(isMark)
    || voices.find(voice => usEnglish(voice) && voice.localService)
    || voices.find(voice => english(voice) && voice.localService)
    || voices.find(usEnglish)
    || voices.find(english)
    || voices.find(voice => voice.default)
    || voices[0]
}

interface Playback {
  synth: SpeechSynthesis
  utterance: SpeechSynthesisUtterance | null
  onEnd: () => void
  onStart?: () => void
  onLoadingChange?: LoadingChange
  loading: boolean
  started: boolean
  cancelVoiceWait?: () => void
  startTimer?: ReturnType<typeof setTimeout>
  resolve: () => void
  reject: (error: Error) => void
}
let active: Playback | null = null
let playbackQueue: Promise<void> = Promise.resolve()
let queueGeneration = 0

function browserSpeech(): SpeechSynthesis | null {
  try { return typeof window !== 'undefined' && window.speechSynthesis ? window.speechSynthesis : null } catch { return null }
}

/** Compatibility with existing prefetch callers: discover OS voices, no audio/model downloads. */
export function prefetchMascotSpeech(_text: string): void {
  warmupMascotVoice()
}
export function warmupMascotVoice(): void {
  try { browserSpeech()?.getVoices() } catch { /* An explicit read reports unsupported/blocked speech. */ }
}

function setLoading(playback: Playback, loading: boolean) {
  if (playback.loading === loading) return
  playback.loading = loading
  playback.onLoadingChange?.(loading)
}

function settle(playback: Playback, error?: Error) {
  if (active !== playback) return
  active = null
  clearTimeout(playback.startTimer)
  playback.cancelVoiceWait?.()
  if (playback.utterance) {
    playback.utterance.onstart = null
    playback.utterance.onend = null
    playback.utterance.onerror = null
  }
  setLoading(playback, false)
  if (error) playback.reject(error)
  else playback.resolve()
  playback.onEnd()
}

export function stopMascotVoice(): void {
  queueGeneration++
  const playback = active
  if (playback) settle(playback)
  // Cancel after detaching handlers: some engines synchronously emit interrupted/canceled.
  try { browserSpeech()?.cancel() } catch { /* Stopping is safe even when speech is unavailable. */ }
  // A canceled engine must not hold subsequent user-initiated reads behind it.
  playbackQueue = Promise.resolve()
}

function readyVoices(playback: Playback): Promise<SpeechSynthesisVoice[]> {
  const voices = playback.synth.getVoices()
  if (voices.length) return Promise.resolve(voices)
  // Some browsers populate voices asynchronously. Never wait for a downloaded
  // model or for Mark specifically; use the engine default after a short bound.
  return new Promise(resolve => {
    let done = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const finish = () => {
      if (done) return
      done = true
      clearTimeout(timer)
      playback.synth.removeEventListener('voiceschanged', changed)
      playback.cancelVoiceWait = undefined
      try { resolve(playback.synth.getVoices()) } catch { resolve([]) }
    }
    const changed = () => { if (playback.synth.getVoices().length) finish() }
    playback.cancelVoiceWait = finish
    playback.synth.addEventListener('voiceschanged', changed)
    timer = setTimeout(finish, 250)
    changed()
  })
}

function playQuestionAloud(text: string, onEnd: () => void, onLoadingChange?: LoadingChange, onStart?: () => void): Promise<void> {
  const cleanText = normalizeTextForSpeech(text)
  if (!cleanText) { onEnd(); return Promise.resolve() }
  const synth = browserSpeech()
  if (!synth || typeof SpeechSynthesisUtterance === 'undefined') {
    onLoadingChange?.(false)
    onEnd()
    return Promise.reject(new Error('Text-to-speech is unavailable in this browser. Use Microsoft Edge or Chrome with an installed English voice.'))
  }
  return new Promise((resolve, reject) => {
    const playback: Playback = { synth, utterance: null, onEnd, onLoadingChange, onStart, loading: false, started: false, resolve, reject }
    active = playback
    setLoading(playback, true)
    void Promise.resolve().then(() => active === playback ? readyVoices(playback) : []).then(voices => {
      if (active !== playback) return
      const utterance = new SpeechSynthesisUtterance(cleanText)
      playback.utterance = utterance // Retain until completion; avoids premature browser GC.
      const voice = selectMascotVoice(voices)
      if (voice) utterance.voice = voice
      utterance.lang = voice?.lang || 'en-US'
      utterance.rate = 1.11
      utterance.pitch = 1
      utterance.volume = 1
      utterance.onstart = () => {
        if (active !== playback || playback.started) return
        playback.started = true
        clearTimeout(playback.startTimer)
        setLoading(playback, false)
        onStart?.()
      }
      utterance.onend = () => settle(playback)
      utterance.onerror = event => settle(playback, new Error(event.error === 'not-allowed'
        ? 'Speech was blocked by the browser. Click Read aloud again and allow audio playback.'
        : `Speech playback failed (${event.error || 'unknown error'}). Check that an English voice is installed.`))
      playback.startTimer = setTimeout(() => {
        if (active !== playback || playback.started) return
        settle(playback, new Error('Speech did not start. Click Read aloud again and check your browser audio permissions.'))
        try { synth.cancel() } catch { /* Already settled. */ }
      }, 3000)
      if (synth.paused) synth.resume()
      synth.speak(utterance)
    }).catch(error => settle(playback, error instanceof Error ? error : new Error(String(error))))
  })
}

export function readQuestionAloud(
  text: string,
  onEnd: () => void = () => {},
  onLoadingChange?: LoadingChange,
  onStart?: () => void,
): Promise<void> {
  const generation = queueGeneration
  const playback = playbackQueue.catch(() => {}).then(() => {
    if (generation !== queueGeneration) return
    return playQuestionAloud(text, onEnd, onLoadingChange, onStart)
  })
  playbackQueue = playback
  return playback
}
