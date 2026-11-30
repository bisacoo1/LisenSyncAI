import { useCallback, useEffect, useRef, useState } from 'react'
import { TtsMascot } from '@/components/ui/TtsMascot'
import { Button } from '@/components/ui/Button'
import { useToast } from '@/components/ui/Toast'
import { readQuestionAloud, stopMascotVoice } from '@/lib/mascotVoice'

const LILO_MOTION_STORAGE_KEY = 'lilo-animations-enabled'

export function getAnswerFeedbackMessage(correct: boolean, answerText?: string): string {
  const correctAnswer = answerText?.trim()
  if (correct) return correctAnswer ? `Correct! The answer is ${correctAnswer}.` : 'Correct!'
  return correctAnswer ? `Not quite! The correct answer is ${correctAnswer}.` : 'Not quite!'
}

interface LiloSpeechPanelProps {
  text: string
  nextQuestionToken: number
  reaction?: 'laughing'
  answerCorrect?: boolean
  answerText?: string
  muted: boolean
  onMutedChange: (muted: boolean) => void
  readyPromptOpen: boolean
  announceReadyPrompt: boolean
  onReadyPromptAnnounced: () => void
  onReadyPromptResponse: () => void
}

export default function LiloSpeechPanel({
  text,
  nextQuestionToken,
  reaction,
  answerCorrect,
  answerText,
  muted,
  onMutedChange,
  readyPromptOpen,
  announceReadyPrompt,
  onReadyPromptAnnounced,
  onReadyPromptResponse,
}: LiloSpeechPanelProps) {
  const { addToast } = useToast()
  const [motionOverride, setMotionOverride] = useState<boolean | null>(() => {
    if (typeof window === 'undefined') return null
    const stored = window.localStorage.getItem(LILO_MOTION_STORAGE_KEY)
    if (stored === 'true') return true
    if (stored === 'false') return false
    return null
  })
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [voiceLoading, setVoiceLoading] = useState(false)
  const readyPromptSpoken = useRef(false)
  const previousQuestionToken = useRef(nextQuestionToken)
  const spokenAnswerFeedback = useRef<string | null>(null)
  const mutedRef = useRef(muted)
  const addToastRef = useRef(addToast)
  const motionEnabled = motionOverride ?? true
  mutedRef.current = muted
  addToastRef.current = addToast

  function stopSpeaking() {
    stopMascotVoice()
    setIsSpeaking(false)
    setVoiceLoading(false)
  }

  function toggleMotion() {
    const enabled = !motionEnabled
    try {
      window.localStorage.setItem(LILO_MOTION_STORAGE_KEY, String(enabled))
    } catch {
      addToast({
        type: 'error',
        title: 'Could not save Dr. Hoot’s animation setting',
        message: 'Your browser blocked local storage; this change will last only for this visit.',
      })
    }
    setMotionOverride(enabled)
  }

  const speakMessage = useCallback((message: string) => {
    const cleanMessage = message.trim()
    if (!cleanMessage || mutedRef.current) return
    stopMascotVoice()
    setIsSpeaking(false)
    setVoiceLoading(false)
    const playback = readQuestionAloud(
      cleanMessage,
      () => setIsSpeaking(false),
      setVoiceLoading,
      () => setIsSpeaking(true),
    )
    void playback.catch(error => {
      setIsSpeaking(false)
      setVoiceLoading(false)
      addToastRef.current({
        type: 'error',
        title: 'Dr. Hoot could not speak',
        message: error instanceof Error ? error.message : 'Speech playback failed.',
      })
    })
  }, [])

  useEffect(() => {
    if (previousQuestionToken.current === nextQuestionToken) return
    previousQuestionToken.current = nextQuestionToken
    speakMessage(text)
  }, [nextQuestionToken, speakMessage, text])

  useEffect(() => {
    if (!announceReadyPrompt || readyPromptSpoken.current) return
    readyPromptSpoken.current = true
    onReadyPromptAnnounced()
    speakMessage('Are you ready?')
  }, [announceReadyPrompt, onReadyPromptAnnounced, speakMessage])

  useEffect(() => {
    if (answerCorrect === undefined) {
      spokenAnswerFeedback.current = null
      return
    }

    const feedbackKey = `${nextQuestionToken}:${answerCorrect}`
    if (spokenAnswerFeedback.current === feedbackKey) return
    spokenAnswerFeedback.current = feedbackKey
    speakMessage(getAnswerFeedbackMessage(answerCorrect, answerText))
  }, [answerCorrect, answerText, nextQuestionToken, speakMessage])

  function toggleMuted() {
    const nextMuted = !muted
    onMutedChange(nextMuted)
    if (nextMuted) stopSpeaking()
  }

  function respondToReady(ready: boolean) {
    onReadyPromptResponse()
    if (ready) speakMessage(text)
    else stopSpeaking()
  }

  return (
    <div className="lilo-speech-widget">
      <div className="lilo-speech-stage">
        <button
          type="button"
          className={`lilo-mascot-button${isSpeaking ? ' is-speaking' : ''}${motionEnabled ? ' is-motion-enabled' : ''}`}
          aria-label="Read question aloud"
          title="Read question aloud"
          onClick={() => speakMessage(text)}
          disabled={muted || !text.trim()}
        >
          <TtsMascot size={144} variant="idle" speaking={isSpeaking} reaction={reaction} motionEnabled={motionEnabled} />
        </button>
        {(voiceLoading || isSpeaking) && <p className="mascot-voice-loading" role="status">Dr. Hoot is talking…</p>}
        {readyPromptOpen && (
          <section className="lilo-ready-prompt" role="group" aria-labelledby="lilo-ready-prompt-title">
            <p id="lilo-ready-prompt-title">Are you ready?</p>
            <div className="lilo-ready-prompt__actions">
              <Button variant="primary" size="sm" onClick={() => respondToReady(true)} disabled={!text.trim()}>
                Yes
              </Button>
              <Button variant="outline" size="sm" onClick={() => respondToReady(false)}>
                No
              </Button>
            </div>
          </section>
        )}
      </div>
      <div className="lilo-speech-actions">
        <Button
          className="lilo-speech-launcher"
          variant={muted ? 'danger' : 'outline'}
          size="sm"
          leftIcon={muted ? 'volume-x' : 'volume-2'}
          aria-label={muted ? 'Unmute Dr. Hoot' : 'Mute Dr. Hoot'}
          aria-pressed={muted}
          onClick={toggleMuted}
        >
          {muted ? 'Unmute' : 'Mute'}
        </Button>
        <Button
          className="lilo-motion-toggle"
          variant="ghost"
          size="sm"
          aria-label="Dr. Hoot animations"
          aria-pressed={motionEnabled}
          onClick={toggleMotion}
        >
          Animations: {motionEnabled ? 'On' : 'Off'}
        </Button>
      </div>

    </div>
  )
}
