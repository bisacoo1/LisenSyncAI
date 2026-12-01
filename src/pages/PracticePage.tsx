import QuestionSourcePanel from '@/components/QuestionSourcePanel'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import { getProgram } from '@/lib/syllabus'
import { supabase } from '@/lib/supabase'
import { generateStudyHint } from '@/lib/ai'
import { isCardDue, scheduleReview, type ReviewQuality } from '@/lib/srs'
import { buildPracticeReviewQueue, updatePracticeReviewQueue, type PracticeReviewAttempt, type PracticeReviewQueueItem } from '@/lib/practiceReview'
import { getStudyModeProgress, isStudyMode, parseCompletedStudyModes, studyModeProgressKey } from '@/lib/studyModeProgress'
import { getEnumerationPromptCount } from '@/lib/practiceItemValidation'
import { evaluateScientificExpression } from '@/lib/studyTools'
import { prefetchMascotSpeech, readQuestionAloud, stopMascotVoice, warmupMascotVoice } from '@/lib/mascotVoice'
import type { CalculationAnswer, CalculationQuestion, Flashcard, McqAnswer, McqQuestion, PracticeItem, PracticeType, SequenceAnswer, SequenceQuestion, DiagnosisAnswer, DiagnosisQuestion, EnumerationAnswer } from '@/types'
import { AnimatedNumber, Card, CardHeader, CardContent, Button, Badge, Icon, EmptyState, Tabs, useToast, type TabItem } from '@/components/ui'
import LevelUpCelebration from '@/components/LevelUpCelebration'
import AiHelper from '@/components/AiHelper'
import LiloSpeechPanel, { getAnswerFeedbackMessage } from '@/components/LiloSpeechPanel'
import SavedStudyHint from '@/components/SavedStudyHint'

function isPracticeMode(value: string): value is 'flashcards' | PracticeType {
  return value === 'flashcards' || isStudyMode(value)
}

type RunnerReviewQuestion = {
  q: string
  options: string[]
  answer: number
  pearl: string
  practiceItemId?: string
  subject?: string
  materialId?: string
}

type PracticeSessionItem = PracticeItem & {
  runnerReview?: { sourcePracticeItemId?: string }
}

const RUNNER_REVIEW_ITEM_ID = 'rx-runner-review-question'

function isRunnerReviewQuestion(value: unknown): value is RunnerReviewQuestion {
  if (!value || typeof value !== 'object') return false
  const question = value as Record<string, unknown>
  return typeof question.q === 'string'
    && question.q.trim().length > 0
    && Array.isArray(question.options)
    && question.options.length >= 2
    && question.options.every(option => typeof option === 'string')
    && Number.isInteger(question.answer)
    && (question.answer as number) >= 0
    && (question.answer as number) < question.options.length
    && typeof question.pearl === 'string'
    && (question.practiceItemId === undefined || typeof question.practiceItemId === 'string')
    && (question.subject === undefined || typeof question.subject === 'string')
    && (question.materialId === undefined || typeof question.materialId === 'string')
}

function formatCalculationValue(answer: CalculationAnswer): string {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: answer.precision,
    maximumFractionDigits: answer.precision,
    useGrouping: false,
  }).format(answer.value)
}

export default function PracticePage() {
  const { profile, user, refreshProfile } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const runnerReviewQuestions = useMemo(() => {
    if (!location.state || typeof location.state !== 'object') return []
    const state = location.state as { rxRunnerQuestions?: unknown; rxRunnerQuestion?: unknown }
    if (Array.isArray(state.rxRunnerQuestions)) {
      return state.rxRunnerQuestions.filter(isRunnerReviewQuestion)
    }
    return isRunnerReviewQuestion(state.rxRunnerQuestion) ? [state.rxRunnerQuestion] : []
  }, [location.state])
  const program = profile ? getProgram(profile.board_program) : null
  const [mode, setMode] = useState<'flashcards' | PracticeType>('mcq')
  const [subject, setSubject] = useState<string>('')
  const [folderSubject, setFolderSubject] = useState('')
  const [materialId, setMaterialId] = useState('')
  const [materialInfo, setMaterialInfo] = useState<{ id: string; title: string } | null>(null)
  const [availableStudyModes, setAvailableStudyModes] = useState<string[] | null>(null)
  const [completedStudyModes, setCompletedStudyModes] = useState<string[]>([])
  const [studyModesUnavailable, setStudyModesUnavailable] = useState(false)
  const [items, setItems] = useState<PracticeSessionItem[]>([])
  const [flashcards, setFlashcards] = useState<Flashcard[]>([])
  const [idx, setIdx] = useState(0)
  const [reveal, setReveal] = useState(false)
  const [selected, setSelected] = useState<number | null>(null)
  const [diagInput, setDiagInput] = useState('')
  const [calculationInput, setCalculationInput] = useState('')
  const [calculationExpression, setCalculationExpression] = useState('')
  const [calculationResult, setCalculationResult] = useState('')
  const [liloMuted, setLiloMuted] = useState(false)
  const [seqOrder, setSeqOrder] = useState<string[]>([])
  const [feedback, setFeedback] = useState<{ correct: boolean; text: string } | null>(null)
  const [rationaleLoading, setRationaleLoading] = useState(false)
  const [rationaleSpeaking, setRationaleSpeaking] = useState(false)
  const [nextQuestionToken, setNextQuestionToken] = useState(0)
  const [readyPromptOpen, setReadyPromptOpen] = useState(false)
  const [readyPromptAnnounced, setReadyPromptAnnounced] = useState(false)
  const [reviewFilter, setReviewFilter] = useState<'all' | 'due' | null>(null)
  const [reviewQueue, setReviewQueue] = useState<PracticeReviewQueueItem[]>([])
  const [reviewQueueUnavailable, setReviewQueueUnavailable] = useState(false)
  const [sessionResults, setSessionResults] = useState<Record<string, boolean>>({})
  const [sessionCardRatings, setSessionCardRatings] = useState<Record<string, ReviewQuality>>({})
  const [leaderboardSessionId, setLeaderboardSessionId] = useState<string | null>(null)
  const [sessionBonusPoints, setSessionBonusPoints] = useState<number | null>(null)
  const [completingSetBonus, setCompletingSetBonus] = useState(false)
  const [loading, setLoading] = useState(false)
  const [reviewGate, setReviewGate] = useState<
    | { status: 'checking' | 'clear'; mode: 'flashcards' | PracticeType }
    | { status: 'blocked'; mode: PracticeType; subject: string }
    | { status: 'error'; mode: PracticeType; message: string }
  >({ status: 'checking', mode: 'mcq' })
  const [reviewGateRetry, setReviewGateRetry] = useState(0)
  const loadRequest = useRef(0)
  const hintRequest = useRef(0)
  const attemptSubmitting = useRef(false)
  const leaderboardCompletionSubmitted = useRef<string | null>(null)
  const readyPromptScheduled = useRef(false)
  const practicePanelRef = useRef<HTMLDivElement>(null)
  const focusPanelAfterAdvance = useRef(false)
  const [hints, setHints] = useState<string[]>([])
  const [hintLoading, setHintLoading] = useState(false)
  const [levelUp, setLevelUp] = useState<number | null>(null)
  const { addToast } = useToast()
  const isCourse = profile?.track === 'course'
  const folderLabelParam = searchParams.get('folder') || ''
  const markReadyPromptAnnounced = useCallback(() => setReadyPromptAnnounced(true), [])
  const closeReadyPrompt = useCallback(() => setReadyPromptOpen(false), [])

  useEffect(() => () => stopMascotVoice(), [])
  useEffect(() => {
    warmupMascotVoice()
  }, [])

  useEffect(() => {
    const qpMode = searchParams.get('mode')
    const qpSubject = searchParams.get('subject')
    if (qpSubject) setLoading(true)
    if (qpMode && isPracticeMode(qpMode)) {
      setMode(qpMode)
    } else {
      setMode('mcq')
    }
    setSubject(qpSubject || '')
    setMaterialId(searchParams.get('material') || '')
    const review = searchParams.get('review')
    setReviewFilter(qpMode === 'flashcards' ? null : review === 'all' || review === 'due' ? review : null)
  }, [searchParams])

  useEffect(() => {
    if (!profile || mode === 'flashcards' || runnerReviewQuestions.length > 0) {
      setReviewGate({ status: 'clear', mode })
      return
    }

    let active = true
    setReviewGate({ status: 'checking', mode })
    void supabase.from('flashcards').select('subject')
      .eq('user_id', profile.id)
      .eq('study_track', profile.track || 'board')
      .not('last_reviewed_at', 'is', null)
      .lte('next_review_at', new Date().toISOString())
      .limit(1)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return
        if (error) {
          setLoading(false)
          setReviewGate({ status: 'error', mode, message: error.message })
          return
        }
        if (data?.subject) setLoading(false)
        setReviewGate(data?.subject
          ? { status: 'blocked', mode, subject: data.subject }
          : { status: 'clear', mode })
      })

    return () => { active = false }
  }, [profile?.id, profile?.track, mode, reviewGateRetry, runnerReviewQuestions])

  useEffect(() => {
    let cancelled = false
    setFolderSubject(folderLabelParam)
    const profileId = profile?.id
    if (!profileId || !materialId) {
      setMaterialInfo(null)
      return
    }

    async function loadMaterialInfo() {
      const { data: material, error: materialError } = await supabase
        .from('review_materials')
        .select('title,subject_folder_id')
        .eq('user_id', profileId)
        .eq('id', materialId)
        .maybeSingle()
      if (cancelled) return
      if (materialError) {
        addToast({ type: 'error', title: 'Could not load reviewer details', message: materialError.message })
        return
      }
      setMaterialInfo(material ? { id: materialId, title: material.title } : null)
      if (folderLabelParam || !material?.subject_folder_id) return

      const { data: folder, error: folderError } = await supabase
        .from('user_subjects')
        .select('name')
        .eq('user_id', profileId)
        .eq('study_track', profile?.track || 'board')
        .eq('id', material.subject_folder_id)
        .maybeSingle()
      if (cancelled) return
      if (folderError) {
        addToast({ type: 'error', title: 'Could not load reviewer folder', message: folderError.message })
        return
      }
      if (folder?.name) setFolderSubject(folder.name)
    }

    void loadMaterialInfo()
    return () => { cancelled = true }
  }, [profile?.id, materialId, folderLabelParam, addToast])

  useEffect(() => {
    if (runnerReviewQuestions.length > 0) return
    const profileId = profile?.id
    const resumeSubject = searchParams.get('subject')?.trim()
    if (!profileId || !resumeSubject) return

    const params = new URLSearchParams(searchParams)
    const requestedMode = params.get('mode') || 'mcq'
    const resumeStudy = {
      to: `/practice?${params.toString()}`,
      subject: resumeSubject,
      mode: isPracticeMode(requestedMode) ? requestedMode : 'mcq',
      folder: params.get('folder') || '',
      setTitle: materialInfo?.id === params.get('material') ? materialInfo.title : '',
    }

    try {
      localStorage.setItem(`pharmora-resume-study:${profileId}`, JSON.stringify(resumeStudy))
    } catch (error) {
      addToast({
        type: 'error',
        title: 'Could not save your study session',
        message: error instanceof Error ? error.message : 'Local storage is unavailable.',
      })
    }
  }, [profile?.id, searchParams, materialInfo, runnerReviewQuestions, addToast])

  useEffect(() => {
    const profileId = profile?.id
    if (!profileId || !subject) {
      setCompletedStudyModes([])
      return
    }

    try {
      const key = studyModeProgressKey(profileId, materialId, subject)
      setCompletedStudyModes(parseCompletedStudyModes(localStorage.getItem(key)))
    } catch (error) {
      addToast({
        type: 'error',
        title: 'Could not load study mode progress',
        message: error instanceof Error ? error.message : 'Local storage is unavailable.',
      })
      setCompletedStudyModes([])
    }
  }, [profile?.id, materialId, subject, addToast])

  useEffect(() => {
    if (runnerReviewQuestions.length > 0) {
      setAvailableStudyModes(['mcq'])
      setStudyModesUnavailable(false)
      return
    }

    const profileId = profile?.id
    if (!profileId || !subject) {
      setAvailableStudyModes(null)
      setStudyModesUnavailable(false)
      return
    }

    let active = true
    setAvailableStudyModes(null)
    setStudyModesUnavailable(false)

    async function loadAvailableStudyModes() {
      try {
        let flashcardQuery = supabase.from('flashcards')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', profileId)
          .eq('study_track', profile?.track || 'board')
        let practiceItemQuery = supabase.from('practice_items')
          .select('type')
          .eq('user_id', profileId)
          .eq('study_track', profile?.track || 'board')
        if (materialId) {
          flashcardQuery = flashcardQuery.eq('material_id', materialId)
          practiceItemQuery = practiceItemQuery.eq('material_id', materialId)
        } else {
          flashcardQuery = flashcardQuery.eq('subject', subject)
          practiceItemQuery = practiceItemQuery.eq('subject', subject)
        }

        const [flashcardResult, practiceItemResult] = await Promise.all([flashcardQuery, practiceItemQuery])
        if (!active) return
        const error = flashcardResult.error || practiceItemResult.error
        if (error) throw new Error(error.message)

        const available = new Set<string>()
        if ((flashcardResult.count || 0) > 0) available.add('flashcards')
        for (const item of practiceItemResult.data || []) {
          if (isStudyMode(item.type)) available.add(item.type)
        }
        setAvailableStudyModes([...available])
      } catch (error) {
        if (!active) return
        setStudyModesUnavailable(true)
        addToast({
          type: 'error',
          title: 'Could not check available study modes',
          message: error instanceof Error ? error.message : 'Please try again.',
        })
      }
    }

    void loadAvailableStudyModes()
    return () => { active = false }
  }, [profile?.id, materialId, subject, runnerReviewQuestions, addToast])

  useEffect(() => {
    if (runnerReviewQuestions.length > 0) return

    const profileId = profile?.id
    const sessionLength = mode === 'flashcards' ? flashcards.length : items.length
    const unansweredCount = mode === 'flashcards'
      ? Math.max(flashcards.length - Object.keys(sessionCardRatings).length, 0)
      : Math.max(items.length - Object.keys(sessionResults).length, 0)
    const dataMatchesMode = mode === 'flashcards'
      ? flashcards.length > 0 && flashcards.every(card =>
        card.subject === subject && (!materialId || card.material_id === materialId)
      )
      : items.length > 0 && items.every(item =>
        item.type === mode && item.subject === subject && (!materialId || item.material_id === materialId)
      )
    if (!profileId || !subject || loading || reviewFilter || !dataMatchesMode
      || (mode !== 'flashcards' && (reviewGate.status !== 'clear' || reviewGate.mode !== mode))
      || !sessionLength || idx < sessionLength || unansweredCount > 0) return

    try {
      const key = studyModeProgressKey(profileId, materialId, subject)
      const completed = parseCompletedStudyModes(localStorage.getItem(key))
      if (completed.includes(mode)) return
      const updated = [...new Set([...completed, mode])]
      localStorage.setItem(key, JSON.stringify(updated))
      setCompletedStudyModes(updated)
    } catch (error) {
      addToast({
        type: 'error',
        title: 'Could not save study mode progress',
        message: error instanceof Error ? error.message : 'Local storage is unavailable.',
      })
    }
  }, [
    profile?.id, subject, materialId, mode, idx, loading, reviewFilter, reviewGate.status, reviewGate.mode,
    flashcards, items, sessionCardRatings, sessionResults, runnerReviewQuestions, addToast,
  ])

  useEffect(() => {
    if (!profile || !subject || (mode !== 'flashcards' && (reviewGate.status !== 'clear' || reviewGate.mode !== mode))) return
    load()
    return () => { loadRequest.current += 1 }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id, subject, mode, materialId, reviewFilter, reviewGate.status, runnerReviewQuestions])

  async function load() {
    if (!profile || (mode !== 'flashcards' && (reviewGate.status !== 'clear' || reviewGate.mode !== mode))) return
    const request = ++loadRequest.current
    setLoading(true); setIdx(0); setReveal(false); setFeedback(null); setSelected(null); setDiagInput(''); setCalculationInput('')
    setLeaderboardSessionId(null)
    setSessionBonusPoints(null)
    setCompletingSetBonus(false)
    leaderboardCompletionSubmitted.current = null
    setReviewQueue([]); setSessionResults({}); setSessionCardRatings({})
    setReviewQueueUnavailable(false)
    if (runnerReviewQuestions.length > 0 && mode === 'mcq') {
      const reviewItems: PracticeSessionItem[] = []
      for (const [index, question] of runnerReviewQuestions.entries()) {
        let savedItem: PracticeItem | null = null
        if (question.practiceItemId) {
          const { data, error } = await supabase.from('practice_items')
            .select('*')
            .eq('user_id', profile.id)
            .eq('id', question.practiceItemId)
            .maybeSingle()
          if (request !== loadRequest.current) return
          if (error) {
            addToast({ type: 'error', title: 'Could not load the saved question', message: error.message })
          } else {
            savedItem = data as PracticeItem | null
          }
        }

        const reviewItem = savedItem || {
          id: `${RUNNER_REVIEW_ITEM_ID}-${index}`,
          user_id: profile.id,
          material_id: question.materialId || null,
          board_program: profile.board_program,
          subject: question.subject || subject,
          type: 'mcq',
          question: { stem: question.q, options: question.options },
          answer: { correctIndex: question.answer },
          rationale: question.pearl || null,
        }
        reviewItems.push({
          ...reviewItem,
          id: `${RUNNER_REVIEW_ITEM_ID}-${index}`,
          runnerReview: { sourcePracticeItemId: savedItem?.id },
        })
      }
      if (request !== loadRequest.current) return
      setItems(reviewItems)
      setFlashcards([])

      const savedItemIds = [...new Set(reviewItems.flatMap(item =>
        item.runnerReview?.sourcePracticeItemId ? [item.runnerReview.sourcePracticeItemId] : []
      ))]
      if (savedItemIds.length > 0) {
        const { data: sessionId, error: sessionError } = await supabase.rpc('start_practice_session', {
          p_practice_item_ids: savedItemIds,
        })
        if (request !== loadRequest.current) return
        if (sessionError) {
          addToast({ type: 'warning', title: 'Set bonus unavailable', message: sessionError.message })
        } else if (typeof sessionId === 'string') {
          setLeaderboardSessionId(sessionId)
        }
      }

      setLoading(false)
      return
    }

    if (mode === 'flashcards') {
      const now = new Date().toISOString()
      const cardQuery = () => {
        let query = supabase.from('flashcards').select('*').eq('user_id', profile.id).eq('subject', subject).eq('study_track', profile.track || 'board')
        if (materialId) query = query.eq('material_id', materialId)
        return query
      }
      // Due reviews must come first so a large number of new cards cannot hide
      // the cards that are blocking practice behind the 50-card session limit.
      const dueResult = await cardQuery().not('last_reviewed_at', 'is', null)
        .lte('next_review_at', now).order('next_review_at', { ascending: true }).limit(50)
      if (request !== loadRequest.current) return
      const due = (dueResult.data as Flashcard[]) || []
      const otherResult = !dueResult.error && due.length < 50
        ? await cardQuery().or(`last_reviewed_at.is.null,next_review_at.gt.${now}`)
          .order('next_review_at', { ascending: true }).limit(50 - due.length)
        : null
      if (request !== loadRequest.current) return
      const error = dueResult.error || otherResult?.error
      if (error) addToast({ type: 'error', title: 'Could not load flashcards', message: error.message })
      setFlashcards(error ? [] : [...due, ...((otherResult?.data as Flashcard[]) || [])])
      setItems([])
    } else {
      const { data: attempts, error: attemptsError } = await supabase
        .from('attempts')
        .select('practice_item_id,is_correct,created_at')
        .eq('user_id', profile.id)
        .eq('study_track', profile.track || 'board')
        .eq('subject', subject)
        .eq('type', mode)
        .not('practice_item_id', 'is', null)
        .order('created_at', { ascending: false })
        .limit(1000)
      if (request !== loadRequest.current) return

      if (attemptsError && reviewFilter) {
        addToast({ type: 'error', title: 'Could not load review history', message: attemptsError.message })
        setReviewQueueUnavailable(true)
        setItems([])
        setFlashcards([])
        setLoading(false)
        return
      }
      if (attemptsError) {
        addToast({ type: 'error', title: 'Could not load review history', message: attemptsError.message })
      }

      let queue = buildPracticeReviewQueue((attempts || []) as PracticeReviewAttempt[])
      if (materialId && queue.length > 0) {
        const { data: materialItems, error: materialItemsError } = await supabase
          .from('practice_items')
          .select('id')
          .eq('user_id', profile.id)
          .eq('subject', subject)
          .eq('type', mode)
          .eq('material_id', materialId)
          .in('id', queue.map(item => item.practice_item_id))
        if (request !== loadRequest.current) return
        if (materialItemsError) {
          addToast({ type: 'error', title: 'Could not filter review history', message: materialItemsError.message })
          if (reviewFilter) {
            setReviewQueueUnavailable(true)
            setItems([])
            setFlashcards([])
            setLoading(false)
            return
          }
          queue = []
        } else {
          const materialIds = new Set((materialItems || []).map(item => item.id))
          queue = queue.filter(item => materialIds.has(item.practice_item_id))
        }
      }

      setReviewQueue(queue)
      const reviewItems = reviewFilter === 'due'
        ? queue.filter(item => Date.parse(item.next_review_at) <= Date.now())
        : reviewFilter === 'all' ? queue : null
      if (reviewItems && reviewItems.length === 0) {
        setItems([])
        setFlashcards([])
        setLoading(false)
        return
      }

      let query = supabase.from('practice_items').select('*').eq('user_id', profile.id).eq('subject', subject).eq('study_track', profile.track || 'board').eq('type', mode)
      if (materialId) query = query.eq('material_id', materialId)
      if (reviewItems) query = query.in('id', reviewItems.map(item => item.practice_item_id))
      const { data, error } = await query.limit(reviewItems ? 1000 : 50)
      if (request !== loadRequest.current) return
      if (error) {
        addToast({ type: 'error', title: 'Could not load practice questions', message: error.message })
        if (reviewFilter) setReviewQueueUnavailable(true)
        setItems([])
        setFlashcards([])
        setLoading(false)
        return
      }
      const list = (data as PracticeItem[]) || []
      if (reviewItems) {
        const order = new Map(reviewItems.map((item, index) => [item.practice_item_id, index]))
        list.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))
      }
      setItems(list)
      setFlashcards([])
      if (['mcq', 'identification', 'enumeration', 'calculation'].includes(mode) && list.length > 0) {
        const { data: sessionId, error: sessionError } = await supabase.rpc('start_practice_session', {
          p_practice_item_ids: list.map(item => item.id),
        })
        if (request !== loadRequest.current) return
        if (sessionError) {
          addToast({ type: 'warning', title: 'Set bonus unavailable', message: sessionError.message })
        } else if (typeof sessionId === 'string') {
          setLeaderboardSessionId(sessionId)
        } else {
          addToast({ type: 'warning', title: 'Set bonus unavailable', message: 'The practice session could not be initialized.' })
        }
      }
      if (mode === 'sequence' && list[0]) {
        const q = list[0].question as SequenceQuestion
        setSeqOrder([...(q.items || [])].sort(() => Math.random() - 0.5))
      }
    }
    setLoading(false)
  }

  useEffect(() => {
    if (mode === 'sequence' && items[idx]?.type === 'sequence') {
      const q = items[idx].question as SequenceQuestion
      setSeqOrder([...(q.items || [])].sort(() => Math.random() - 0.5))
      setFeedback(null)
    }
  }, [idx, mode, items])

  useEffect(() => {
    if (!focusPanelAfterAdvance.current) return
    focusPanelAfterAdvance.current = false
    practicePanelRef.current?.focus()
  }, [idx])

  useEffect(() => {
    if (
      !leaderboardSessionId
      || loading
      || idx < items.length
      || items.length === 0
      || !['mcq', 'identification', 'enumeration', 'calculation'].includes(mode)
      || !items.every(item => sessionResults[item.id] !== undefined)
      || leaderboardCompletionSubmitted.current === leaderboardSessionId
    ) return

    leaderboardCompletionSubmitted.current = leaderboardSessionId
    setCompletingSetBonus(true)
    void (async () => {
      try {
        const { data, error } = await supabase.rpc('complete_practice_session', {
          p_session_id: leaderboardSessionId,
        })
        if (leaderboardCompletionSubmitted.current !== leaderboardSessionId) return
        if (error) {
          leaderboardCompletionSubmitted.current = null
          addToast({ type: 'error', title: 'Could not complete practice set', message: error.message })
          return
        }
        const result = Array.isArray(data) ? data[0] : data
        if (!result) {
          leaderboardCompletionSubmitted.current = null
          addToast({ type: 'error', title: 'Could not complete practice set', message: 'The set completion returned no result.' })
          return
        }
        const pointsAwarded = Number(result.points_awarded)
        if (result.bonus_awarded && pointsAwarded > 0) {
          setSessionBonusPoints(pointsAwarded)
          addToast({
            type: 'success',
            title: `+${pointsAwarded} leaderboard points`,
            message: `Set completed with ${result.score}% accuracy.`,
          })
        }
      } finally {
        if (leaderboardCompletionSubmitted.current === leaderboardSessionId) {
          setCompletingSetBonus(false)
        }
      }
    })()
  }, [leaderboardSessionId, loading, idx, items, mode, sessionResults, addToast])

  // The selected mode can change before its new items finish loading. Never
  // render an item from the previous mode as if it had the new question shape.
  const current = useMemo(() => {
    const item = items[idx]
    return item?.type === mode && item.subject === subject && (!materialId || item.material_id === materialId) ? item : undefined
  }, [items, idx, mode, subject, materialId])
  const enumerationItems = current?.type === 'enumeration' ? (current.answer as EnumerationAnswer).items || [] : []
  const enumerationPrompt = current?.type === 'enumeration' ? (current.question as DiagnosisQuestion).prompt : ''
  const requestedEnumerationCount = enumerationPrompt
    ? getEnumerationPromptCount(enumerationPrompt) ?? enumerationItems.length
    : 0
  const enumerationCountMismatch = requestedEnumerationCount !== enumerationItems.length
  const currentCard = useMemo(() => {
    const card = flashcards[idx]
    return card?.subject === subject && (!materialId || card.material_id === materialId) ? card : undefined
  }, [flashcards, idx, subject, materialId])
  const hintKey = `${mode}:${subject}:${materialId}:${idx}:${current?.id || currentCard?.id || ''}`

  useEffect(() => {
    hintRequest.current += 1
    setHints([])
    setHintLoading(false)
    return () => { hintRequest.current += 1 }
  }, [hintKey])

  function selectMode(value: string) {
    const nextMode = value as 'flashcards' | PracticeType
    setLoading(true)
    setMode(nextMode)
    const params = new URLSearchParams(searchParams)
    params.set('mode', nextMode)
    params.delete('review')
    if (subject) params.set('subject', subject)
    if (materialId) params.set('material', materialId)
    setSearchParams(params, { replace: true })
  }

  function browseReviewers() {
    navigate(`/reviewers?from=study&mode=${encodeURIComponent(mode)}`)
  }

  function tryAnotherMode() {
    if (!materialId) {
      navigate('/reviewers?from=study')
      return
    }

    const params = new URLSearchParams({
      from: 'study',
      subject: folderSubject || folderLabelParam || subject,
      material: materialId,
    })
    navigate(`/reviewers?${params.toString()}`)
  }

  function openReviewQueue(filter: 'all' | 'due') {
    const params = new URLSearchParams(searchParams)
    params.set('mode', mode)
    params.set('review', filter)
    if (subject) params.set('subject', subject)
    if (materialId) params.set('material', materialId)
    setSearchParams(params)
  }

  function exitReviewQueue() {
    const params = new URLSearchParams(searchParams)
    params.delete('review')
    setSearchParams(params)
  }

  async function recordAttempt(response: unknown): Promise<boolean | null> {
    const it = items[idx]
    if (!it || !user || !profile || !program || attemptSubmitting.current) return null
    stopMascotVoice()
    if (it.runnerReview && !it.runnerReview.sourcePracticeItemId) {
      const selectedIndex = typeof response === 'object' && response !== null
        ? (response as { selected?: unknown }).selected
        : undefined
      if (!Number.isInteger(selectedIndex)) return null
      const correct = selectedIndex === (it.answer as McqAnswer).correctIndex
      setSessionResults(previous => ({ ...previous, [it.id]: correct }))
      return correct
    }
    attemptSubmitting.current = true
    try {
      const { data, error } = await supabase.rpc('record_practice_attempt', {
        p_practice_item_id: it.runnerReview?.sourcePracticeItemId || it.id,
        p_response: response,
        p_session_id: leaderboardSessionId,
      })
      if (error) throw new Error(error.message)
      const result = Array.isArray(data) ? data[0] : data
      if (!result) throw new Error('Attempt recording returned no result.')
      const correct = Boolean(result.is_correct)
      setSessionResults(previous => ({ ...previous, [it.id]: correct }))
      if (Number(result.points_awarded) > 0) {
        addToast({ type: 'success', title: '+10 leaderboard points', message: 'Correct answer!' })
      }
      if (result.level > result.previous_level) setLevelUp(result.level)
      setReviewQueue(previous => updatePracticeReviewQueue(previous, it.id, correct))
      await refreshProfile()
      return correct
    } catch (e: any) {
      addToast({ type: 'error', title: 'Could not save progress', message: e.message })
      return null
    } finally {
      attemptSubmitting.current = false
    }
  }

  async function rateCard(quality: ReviewQuality) {
    if (!currentCard || !profile) return
    const sched = scheduleReview(currentCard, quality)
    const { data, error } = await supabase.rpc('record_flashcard_review', {
      p_flashcard_id: currentCard.id,
      p_quality: quality,
      p_expected_last_reviewed_at: currentCard.last_reviewed_at || null,
      p_schedule: sched,
    })
    if (error) {
      addToast({ type: 'error', title: 'Could not save review', message: error.message })
      return
    }
    const result = Array.isArray(data) ? data[0] : data
    if (!result) {
      addToast({ type: 'error', title: 'Could not save review', message: 'Review recording returned no result.' })
      return
    }
    setFlashcards(prev => prev.map(c => (c.id === currentCard.id ? { ...c, ...sched } : c)))
    setSessionCardRatings(previous => ({ ...previous, [currentCard.id]: quality }))
    if (result.level > result.previous_level) setLevelUp(result.level)
    try {
      await refreshProfile()
    } catch (error) {
      addToast({ type: 'error', title: 'Could not refresh profile progress', message: error instanceof Error ? error.message : 'Review and progress were saved.' })
    }
    next()
  }

  function speakRationale(text: string) {
    const cleanText = text.trim()
    if (!cleanText) return
    if (rationaleLoading || rationaleSpeaking) {
      stopMascotVoice()
      setRationaleLoading(false)
      setRationaleSpeaking(false)
      return
    }

    stopMascotVoice()
    const playback = readQuestionAloud(
      cleanText,
      () => setRationaleSpeaking(false),
      setRationaleLoading,
      () => setRationaleSpeaking(true),
    )
    void playback.catch(error => {
      setRationaleLoading(false)
      setRationaleSpeaking(false)
      addToast({
        type: 'error',
        title: 'Dr. Hoot could not speak',
        message: error instanceof Error ? error.message : 'Speech playback failed.',
      })
    })
  }

  function rationaleReadButton(text: string) {
    if (!text.trim()) return null
    const active = rationaleLoading || rationaleSpeaking
    return (
      <Button
        className="practice-rationale-read-button"
        variant="ghost"
        size="sm"
        leftIcon="volume-2"
        aria-label={rationaleLoading ? 'Preparing rationale audio' : rationaleSpeaking ? 'Stop rationale reading' : 'Read rationale'}
        aria-pressed={active}
        onClick={() => speakRationale(text)}
        disabled={liloMuted}
      >
        {rationaleLoading ? 'Preparing…' : rationaleSpeaking ? 'Stop reading' : 'Read rationale'}
      </Button>
    )
  }

  async function submitMcq() {
    if (selected == null || !current) return
    const correct = await recordAttempt({ selected })
    if (correct === null) return
    setFeedback({ correct, text: current.rationale || '' })
  }

  async function submitDiagnosis() {
    if (!current) return
    const ans = current.answer as DiagnosisAnswer
    const correct = await recordAttempt({ text: diagInput })
    if (correct === null) return
    setFeedback({ correct, text: current.rationale || `Expected: ${ans.expected}` })
  }

  async function submitSequence() {
    if (!current) return
    const ans = current.answer as SequenceAnswer
    const correct = await recordAttempt({ order: seqOrder })
    if (correct === null) return
    setFeedback({ correct, text: current.rationale || '' })
  }

  async function submitIdentification() {
    if (!current) return
    const ans = current.answer as DiagnosisAnswer
    const correct = await recordAttempt({ text: diagInput })
    if (correct === null) return
    setFeedback({ correct, text: current.rationale || `Expected: ${ans.expected}` })
  }

  async function submitEnumeration() {
    if (!current || enumerationCountMismatch) return
    const correct = await recordAttempt({ text: diagInput })
    if (correct === null) return
    setFeedback({ correct, text: current.rationale || '' })
  }

  async function submitCalculation() {
    if (!current || !calculationInput.trim() || !Number.isFinite(Number(calculationInput))) return
    const correct = await recordAttempt({ value: Number(calculationInput) })
    if (correct === null) return
    setFeedback({ correct, text: current.rationale || '' })
  }

  function updateEnumerationAnswer(index: number, value: string) {
    setDiagInput(previous => {
      const answers = previous.split('\n')
      answers[index] = value
      return answers.join('\n')
    })
  }

  function questionContext(includeAnswer = true): string {
    const it = current
    if (!it) return ''
    const subj = `Board subject: ${it.subject}`
    if (mode === 'mcq') {
      const q = it.question as McqQuestion
      const a = it.answer as McqAnswer
      const answer = includeAnswer
        ? `\nCorrect answer: ${String.fromCharCode(65 + a.correctIndex)} — ${q.options[a.correctIndex]}\nRationale: ${it.rationale || 'none'}`
        : ''
      return `${subj}\nQuestion: ${q.stem}\nOptions:\n${q.options.map((o, i) => `${String.fromCharCode(65 + i)}. ${o}`).join('\n')}${answer}`
    }
    if (mode === 'calculation') {
      const q = it.question as CalculationQuestion
      const a = it.answer as CalculationAnswer
      const answer = includeAnswer
        ? `\nExpected answer: ${formatCalculationValue(a)} ${q.resultUnit}\nFormula: ${q.formula}\nRationale: ${it.rationale || 'none'}`
        : ''
      return `${subj}\nQuestion: ${q.stem}${answer}`
    }
    if (mode === 'diagnosis') {
      const q = it.question as DiagnosisQuestion
      const a = it.answer as DiagnosisAnswer
      const answer = includeAnswer
        ? `\nExpected answer: ${a.expected}${a.acceptable?.length ? ` (also acceptable: ${a.acceptable.join(', ')})` : ''}\nRationale: ${it.rationale || 'none'}`
        : ''
      return `${subj}\nScenario: ${q.scenario}\nPrompt: ${q.prompt}${answer}`
    }
    if (mode === 'sequence') {
      const q = it.question as SequenceQuestion
      const a = it.answer as SequenceAnswer
      const answer = includeAnswer ? `\nCorrect order: ${a.order.join(' → ')}\nRationale: ${it.rationale || 'none'}` : ''
      return `${subj}\nPrompt: ${q.prompt}\nItems: ${q.items.join(' | ')}${answer}`
    }
    if (mode === 'enumeration') {
      const q = it.question as DiagnosisQuestion
      const a = it.answer as EnumerationAnswer
      const answer = includeAnswer ? `\nExpected items:\n${(a.items || []).join('\n')}\nRationale: ${it.rationale || 'none'}` : ''
      return `${subj}\nPrompt: ${q.prompt}${answer}`
    }
    if (mode === 'identification') {
      const q = it.question as DiagnosisQuestion
      const a = it.answer as DiagnosisAnswer
      const answer = includeAnswer
        ? `\nExpected answer: ${a.expected}${a.acceptable?.length ? ` (also acceptable: ${a.acceptable.join(', ')})` : ''}\nRationale: ${it.rationale || 'none'}`
        : ''
      return `${subj}\nScenario: ${q.scenario}\nPrompt: ${q.prompt}${answer}`
    }
    return ''
  }

  function hintBlockedAnswers(): string[] {
    if (mode === 'flashcards') return currentCard ? [currentCard.back] : []
    if (!current) return []
    if (mode === 'mcq') {
      const question = current.question as McqQuestion
      const answer = current.answer as McqAnswer
      return [question.options[answer.correctIndex] || '']
    }
    if (mode === 'diagnosis' || mode === 'identification') {
      const answer = current.answer as DiagnosisAnswer
      return [answer.expected, ...(answer.acceptable || [])]
    }
    if (mode === 'sequence') {
      const answer = current.answer as SequenceAnswer
      return [answer.order.join(' | ')]
    }
    if (mode === 'enumeration') {
      const answer = current.answer as EnumerationAnswer
      return answer.items || []
    }
    if (mode === 'calculation') {
      return [String((current.answer as CalculationAnswer).value)]
    }
    return []
  }

  async function requestHint() {
    if (!program || hintLoading || hints.length >= 2) return
    const contextText = mode === 'flashcards' ? currentCard?.front || '' : questionContext(false)
    if (!contextText.trim()) return
    const request = ++hintRequest.current
    setHintLoading(true)
    try {
      const hint = await generateStudyHint({
        contextText,
        program: program.key,
        subject,
        previousHints: hints,
        forbiddenAnswers: hintBlockedAnswers(),
      })
      if (request === hintRequest.current) setHints(previous => [...previous, hint])
    } catch (error) {
      if (request === hintRequest.current) {
        addToast({
          type: 'error',
          title: 'Hint unavailable',
          message: error instanceof Error ? error.message : 'Please try again.',
        })
      }
    } finally {
      if (request === hintRequest.current) setHintLoading(false)
    }
  }

  function practiceItemSpeechText(item: PracticeItem): string {
    if (item.type === 'mcq') return (item.question as McqQuestion).stem
    if (item.type === 'calculation') return (item.question as CalculationQuestion).stem
    if (item.type === 'sequence') {
      const question = item.question as SequenceQuestion
      return [question.prompt, `Items: ${question.items.join(', ')}.`].filter(Boolean).join(' ')
    }
    if (item.type === 'enumeration') return (item.question as DiagnosisQuestion).prompt
    const question = item.question as DiagnosisQuestion
    return [question.scenario, question.prompt].filter(Boolean).join(' ')
  }

  function flashcardSpeechText(card: Flashcard, includeAnswer: boolean): string {
    return includeAnswer
      ? `Flashcard: ${card.front}. Answer: ${card.back}`
      : `Flashcard: ${card.front}`
  }

  function studySpeechText(): string {
    if (mode === 'flashcards') return currentCard ? flashcardSpeechText(currentCard, reveal) : ''
    return current ? practiceItemSpeechText(current) : ''
  }

  function correctAnswerSpeechText(): string {
    if (!current) return ''

    if (mode === 'mcq') {
      const question = current.question as McqQuestion
      const answer = current.answer as McqAnswer
      const option = question.options[answer.correctIndex]
      return option || ''
    }

    if (mode === 'sequence') {
      return (current.answer as SequenceAnswer).order.join(', then ')
    }

    if (mode === 'enumeration') {
      return ((current.answer as EnumerationAnswer).items || []).join(', ')
    }
    if (mode === 'calculation') {
      const question = current.question as CalculationQuestion
      const answer = current.answer as CalculationAnswer
      return `${formatCalculationValue(answer)} ${question.resultUnit}`
    }

    return (current.answer as DiagnosisAnswer).expected
  }

  const speechText = studySpeechText()
  const correctAnswerText = correctAnswerSpeechText()
  const nextItemCandidate = items[idx + 1]
  const nextItem = nextItemCandidate?.type === mode
    && nextItemCandidate.subject === subject
    && (!materialId || nextItemCandidate.material_id === materialId)
    ? nextItemCandidate
    : undefined
  const nextCardCandidate = flashcards[idx + 1]
  const nextCard = nextCardCandidate?.subject === subject
    && (!materialId || nextCardCandidate.material_id === materialId)
    ? nextCardCandidate
    : undefined
  const nextSpeechText = mode === 'flashcards'
    ? nextCard ? flashcardSpeechText(nextCard, false) : ''
    : nextItem ? practiceItemSpeechText(nextItem) : ''

  useEffect(() => {
    if (loading) return
    prefetchMascotSpeech(speechText)
    prefetchMascotSpeech(nextSpeechText)
    // Compatibility prefetch calls now prime native voice discovery only;
    // Microsoft Mark reads feedback without generating an audio file.
    if (correctAnswerText.trim()) {
      prefetchMascotSpeech(getAnswerFeedbackMessage(true, correctAnswerText))
      prefetchMascotSpeech(getAnswerFeedbackMessage(false, correctAnswerText))
    }
  }, [loading, nextSpeechText, speechText, correctAnswerText])

  useEffect(() => {
    if (readyPromptScheduled.current || loading || !speechText.trim()) return
    const timer = window.setTimeout(() => {
      readyPromptScheduled.current = true
      setReadyPromptOpen(true)
    }, 1000)
    return () => window.clearTimeout(timer)
  }, [loading, speechText])

  function moveSeq(i: number, dir: -1 | 1) {
    const j = i + dir
    if (j < 0 || j >= seqOrder.length) return
    const copy = [...seqOrder]
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
    setSeqOrder(copy)
  }

  function next() {
    focusPanelAfterAdvance.current = true
    stopMascotVoice()
    setNextQuestionToken(token => token + 1)
    setIdx(i => i + 1)
    setReveal(false); setSelected(null); setDiagInput(''); setCalculationInput(''); setCalculationExpression(''); setCalculationResult(''); setFeedback(null)
  }

  function appendCalculationKey(key: string) {
    if (key === 'C') {
      setCalculationExpression('')
      setCalculationResult('')
      return
    }
    if (key === 'back') {
      setCalculationExpression(value => value.slice(0, -1))
      setCalculationResult('')
      return
    }
    setCalculationExpression(value => value + key)
    setCalculationResult('')
  }

  function calculateInlineExpression() {
    if (!calculationExpression.trim()) return
    try {
      const value = evaluateScientificExpression(calculationExpression)
      setCalculationResult(new Intl.NumberFormat('en-US', { maximumFractionDigits: 8, useGrouping: false }).format(value))
    } catch (error) {
      setCalculationResult(error instanceof Error ? error.message : 'Invalid expression')
    }
  }

  function useCalculationResult() {
    if (!calculationResult || !Number.isFinite(Number(calculationResult))) return
    setCalculationInput(calculationResult)
  }

  if (!profile || !program) return null

  const empty = !subject || (mode === 'flashcards' ? flashcards.length === 0 : items.length === 0)
  const done = Boolean(subject) && (mode === 'flashcards' ? idx >= flashcards.length : idx >= items.length)

  const modeTabs: TabItem[] = (isCourse ? [
    { value: 'flashcards', label: 'Flashcards', icon: 'book-open' },
    { value: 'mcq', label: 'Multiple Choice', icon: 'file-text' },
    { value: 'calculation', label: 'Calculations', icon: 'calculator' },
    { value: 'enumeration', label: 'Enumeration', icon: 'list-checks' },
    { value: 'identification', label: 'Identification', icon: 'search' },
  ] : [
    { value: 'flashcards', label: 'Flashcards', icon: 'book-open' },
    { value: 'mcq', label: 'MCQ', icon: 'file-text' },
    { value: 'calculation', label: 'Calculations', icon: 'calculator' },
    { value: 'diagnosis', label: 'Diagnosis', icon: 'brain' },
    { value: 'sequence', label: 'Sequence', icon: 'chevron-up-down' },
  ]).filter(tab => runnerReviewQuestions.length === 0 || tab.value === 'mcq')
  const sessionLength = mode === 'flashcards' ? flashcards.length : items.length
  const sessionProgress = sessionLength ? Math.round(((idx + 1) / sessionLength) * 100) : 0
  const sessionLabel = mode === 'flashcards' ? 'Card' : 'Question'
  const dueReviewCount = reviewQueue.filter(item => Date.parse(item.next_review_at) <= Date.now()).length
  const questionResults = Object.values(sessionResults)
  const answeredQuestionCount = questionResults.length
  const correctQuestionCount = questionResults.filter(correct => correct).length
  const incorrectQuestionCount = answeredQuestionCount - correctQuestionCount
  const ratedCardCount = Object.keys(sessionCardRatings).length
  const againCardCount = Object.values(sessionCardRatings).filter(quality => quality === 'again').length
  const hardCardCount = Object.values(sessionCardRatings).filter(quality => quality === 'hard').length
  const recalledCardCount = Object.values(sessionCardRatings).filter(quality => quality === 'good').length
  const instantCardCount = Object.values(sessionCardRatings).filter(quality => quality === 'easy').length
  const weakFlashcards = flashcards.filter(card =>
    sessionCardRatings[card.id] === 'again' || sessionCardRatings[card.id] === 'hard'
  )
  const unansweredCount = mode === 'flashcards'
    ? Math.max(flashcards.length - ratedCardCount, 0)
    : Math.max(items.length - answeredQuestionCount, 0)
  const modeProgress = getStudyModeProgress(
    availableStudyModes || [],
    completedStudyModes,
    mode,
    unansweredCount === 0
  )
  const allAvailableModesComplete = modeProgress.allComplete
  const canTryAnotherMode = studyModesUnavailable || modeProgress.hasUncompletedAlternative
  const sessionAccuracy = answeredQuestionCount
    ? Math.round((correctQuestionCount / answeredQuestionCount) * 100)
    : 0
  const selectedModeLabel = modeTabs.find(tab => tab.value === mode)?.label || 'Study mode'
  const displaySubject = folderSubject || subject
  const modeDescriptions: Partial<Record<'flashcards' | PracticeType, string>> = {
    flashcards: 'Answer from memory, then rate your recall.',
    mcq: 'Choose the best answer and review the rationale after each question.',
    calculation: 'Solve the problem, then review the formula and worked solution.',
    diagnosis: 'Work through a clinical case and identify the key concept.',
    sequence: 'Arrange clinical or procedural steps in the correct order.',
    enumeration: 'Recall the complete list from memory.',
    identification: 'Type the term or concept that matches each prompt.',
  }
  const selectedModeDescription = modeDescriptions[mode] || 'Choose a reviewer to see the practice sets available.'
  const showCompanion = !loading && !empty && !done && Boolean(current || currentCard)
  const practiceLocked = mode !== 'flashcards'
    && (reviewGate.status !== 'clear' || reviewGate.mode !== mode)
  return (
    <div className="container workspace-page practice-page">
      <header className="practice-focus-header">
        <Button className="practice-exit-button" variant="ghost" leftIcon="arrow-left" onClick={browseReviewers}>
          Change reviewer
        </Button>
        <div className="practice-focus-title">
          <h1>Study mode</h1>
        </div>
      </header>

      <Card variant="elevated" padding="none" className="practice-controls-card">
        <CardContent className="practice-controls-content">
          <div className="practice-controls-grid">
            <div className="practice-mode-control">
              <span className="practice-control-label">STUDY MODE</span>
              <Tabs className="practice-mode-tabs" tabs={modeTabs} value={mode} onChange={selectMode} variant="scrollable" ariaLabel="Study mode" fullWidth />
              <span className="practice-scroll-hint">Scroll for more modes <Icon name="arrow-right" size={13} /></span>
            </div>
          </div>
          <div className="practice-controls-actions">
            {subject && !practiceLocked && (
              <Button className="practice-reload-button" variant="secondary" leftIcon="refresh-cw" onClick={load} disabled={loading}>
                {loading ? 'Loading…' : 'Reload Items'}
              </Button>
            )}
            {subject && !loading && mode !== 'flashcards' && !reviewFilter && reviewQueue.length > 0 && (
              <div className="practice-review-queue">
                <span role="status" aria-live="polite">
                  {dueReviewCount > 0
                    ? `${dueReviewCount} missed ${dueReviewCount === 1 ? 'question is' : 'questions are'} due`
                    : `${reviewQueue.length} ${reviewQueue.length === 1 ? 'question is' : 'questions are'} scheduled for later`}
                </span>
                <div className="practice-review-queue-actions">
                  <Button variant="danger" onClick={() => openReviewQueue('due')} disabled={dueReviewCount === 0}>
                    Review due
                  </Button>
                </div>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {reviewFilter && (
        <section className="practice-review-notice" aria-live="polite">
          <div>
            <strong>{reviewFilter === 'due' ? 'Reviewing questions due now' : 'Reviewing all missed questions'}</strong>
            <p>Questions leave your review queue after you answer them correctly.</p>
          </div>
          <Button variant="outline" onClick={exitReviewQueue}>Return to practice</Button>
        </section>
      )}

      {!loading && !empty && !done && (
        <section className="practice-session-progress" aria-label={`${selectedModeLabel} session progress`}>
          <div className="practice-session-progress-copy">
            <span>{selectedModeLabel}</span>
            <span>{sessionLabel} <AnimatedNumber value={idx + 1} duration={420} /> of {sessionLength}</span>
          </div>
          <div
            className="practice-progress-track"
            role="progressbar"
            aria-label={`${selectedModeLabel} progress`}
            aria-valuemin={0}
            aria-valuemax={sessionLength}
            aria-valuenow={idx + 1}
          >
            <span style={{ width: `${sessionProgress}%` }} />
          </div>
        </section>
      )}

      <div
        ref={practicePanelRef}
        className={`practice-session-panel${showCompanion ? '' : ' practice-session-panel--solo'}`}
        role="tabpanel"
        id={`panel-${mode}`}
        aria-labelledby={`tab-${mode}`}
        tabIndex={0}
      >
      {practiceLocked ? (
        <Card variant="outlined">
          <CardContent className="practice-session-complete" aria-live="polite">
            {reviewGate.status === 'checking' || reviewGate.mode !== mode ? (
              <>
                <Icon name="loader" size={40} />
                <h2>Checking your review progress</h2>
                <p>Practice will unlock when all due flashcards have been reviewed.</p>
              </>
            ) : reviewGate.status === 'blocked' ? (
              <>
                <Icon name="lock" size={40} />
                <h2>Review due flashcards first</h2>
                <p>Finish reviewing your due flashcards in {reviewGate.subject} to unlock practice.</p>
                <Button
                  variant="primary"
                  leftIcon="book-open"
                  onClick={() => navigate(`/practice?mode=flashcards&subject=${encodeURIComponent(reviewGate.subject)}`)}
                >
                  Review flashcards
                </Button>
              </>
            ) : reviewGate.status === 'error' ? (
              <>
                <Icon name="alert-circle" size={40} />
                <h2>Could not check review progress</h2>
                <p>{reviewGate.message}</p>
                <Button variant="primary" onClick={() => setReviewGateRetry(value => value + 1)}>
                  Try again
                </Button>
              </>
            ) : null}
          </CardContent>
        </Card>
      ) : (
      <>
      <div className="practice-session-content">
      {loading && (
        <Card variant="outlined">
          <CardContent style={{ padding: 48, textAlign: 'center' }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
              <div className="spin" style={{ width: 40, height: 40 }}><Icon name="loader" size={40} /></div>
              <span style={{ color: 'var(--muted)' }}>Loading practice items...</span>
            </div>
          </CardContent>
        </Card>
      )}

      {!loading && !subject && (
        <section className="practice-start-card" aria-labelledby="practice-start-title">
          <div className="practice-start-main">
            <div className="practice-start-heading">
              <span className="practice-start-icon" aria-hidden="true"><Icon name="book-open" size={23} /></span>
              <div>
                <h2 id="practice-start-title">Choose a reviewer to start practicing</h2>
              </div>
            </div>
            <p className="practice-start-description">
              Pick a subject folder to see its available practice sets. Your progress is saved as you go.
            </p>
            <div className="practice-start-mode">
              <span className="practice-start-mode-label">SELECTED MODE</span>
              <strong>{selectedModeLabel}</strong>
              <span>{selectedModeDescription}</span>
            </div>
            <Button
              variant="primary"
              size="lg"
              rightIcon="arrow-right"
              onClick={browseReviewers}
              className="practice-start-action"
            >
              Choose reviewer
            </Button>
          </div>
          <ol className="practice-start-steps" aria-label="How to start practicing">
            <li>
              <span className="practice-start-step-number">1</span>
              <span><strong>Choose a subject</strong><small>Open a reviewer folder from your library.</small></span>
            </li>
            <li>
              <span className="practice-start-step-number">2</span>
              <span><strong>Pick a practice set</strong><small>Use the mode you selected above.</small></span>
            </li>
            <li>
              <span className="practice-start-step-number">3</span>
              <span><strong>Learn as you go</strong><small>Get feedback and keep your progress.</small></span>
            </li>
          </ol>
        </section>
      )}

      {!loading && subject && empty && (
        <Card variant="outlined">
          <CardContent>
            <EmptyState
              icon={mode === 'flashcards' ? 'book-open' : 'file-text'}
              title={reviewFilter
                ? reviewQueueUnavailable
                  ? 'Review queue unavailable'
                  : reviewQueue.length ? 'No questions are due yet' : 'No missed questions to review'
                : 'No items found'}
              description={reviewFilter
                ? reviewQueueUnavailable
                  ? 'The missed-question queue could not be loaded. Try again.'
                  : reviewQueue.length
                    ? `${reviewQueue.length} missed ${reviewQueue.length === 1 ? 'question is' : 'questions are'} scheduled for a later review. You can review them now if you prefer.`
                    : 'You have no unanswered missed questions in this review queue.'
                : `No ${mode === 'flashcards' ? 'flashcards' : `${mode.toUpperCase()} questions`} are available for ${subject} yet. Choose another available set or upload a reviewer to generate more.`}
              action={reviewFilter
                ? reviewQueueUnavailable
                  ? { label: 'Try again', onClick: load, variant: 'secondary' }
                  : reviewQueue.length > 0
                    ? { label: 'Review all missed now', onClick: () => openReviewQueue('all'), variant: 'primary' }
                    : { label: 'Return to practice', onClick: exitReviewQueue, variant: 'secondary' }
                : { label: 'Choose another reviewer', onClick: browseReviewers, variant: 'primary' }}
            />
          </CardContent>
        </Card>
      )}

      {!loading && !empty && done && (() => {
        const isFlashcards = mode === 'flashcards'
        const strongRecallCount = recalledCardCount + instantCardCount
        const flashcardRecallPercent = ratedCardCount > 0
          ? Math.round((strongRecallCount / ratedCardCount) * 100)
          : 0
        const displayScorePercent = isFlashcards ? flashcardRecallPercent : sessionAccuracy
        const completionTier = isFlashcards
          ? unansweredCount === 0 && againCardCount === 0 && hardCardCount === 0 && ratedCardCount > 0
            ? 'perfect'
            : flashcardRecallPercent >= 75
              ? 'passed'
              : 'building'
          : unansweredCount === 0 && sessionAccuracy === 100 && sessionLength > 0
            ? 'perfect'
            : sessionAccuracy >= 75
              ? 'passed'
              : 'building'
        const hasEarnedReward = isFlashcards
          ? completionTier === 'perfect'
          : sessionBonusPoints !== null || completionTier === 'perfect'
        const subjectLabel = materialInfo?.title || displaySubject
        const completionHeadline = isFlashcards
          ? completionTier === 'perfect'
            ? sessionLength === 1
              ? 'Card recalled'
              : `All ${sessionLength} cards recalled`
            : 'Flashcards complete'
          : reviewFilter
            ? incorrectQuestionCount === 0 && unansweredCount === 0
              ? 'Review queue cleared'
              : 'Review round finished'
            : completionTier === 'perfect'
              ? sessionLength === 1
                ? 'Question answered right'
                : `All ${sessionLength} questions right`
              : `${selectedModeLabel} complete`
        const completionSummary = isFlashcards
          ? allAvailableModesComplete
            ? `Every study mode for ${subjectLabel} is complete.`
            : completionTier === 'perfect'
              ? `All ${sessionLength} ${sessionLength === 1 ? 'card' : 'cards'} rated Recalled or Instant on ${subjectLabel}.`
              : ratedCardCount === 0
                ? `You skipped all ${sessionLength} ${sessionLength === 1 ? 'card' : 'cards'} in this deck.`
                : weakFlashcards.length > 0
                  ? `${strongRecallCount} of ${ratedCardCount} recalled cleanly — ${weakFlashcards.length} ${weakFlashcards.length === 1 ? 'card needs' : 'cards need'} another pass.`
                  : unansweredCount > 0
                    ? `${ratedCardCount} of ${sessionLength} rated cleanly; ${unansweredCount} skipped.`
                    : `Your spaced-review schedule is updated for ${subjectLabel}.`
          : reviewFilter
            ? incorrectQuestionCount === 0 && unansweredCount === 0
              ? `All ${sessionLength} missed ${sessionLength === 1 ? 'item' : 'items'} answered correctly.`
              : `${correctQuestionCount} of ${sessionLength} right. ${incorrectQuestionCount === 1 ? 'The missed item stays' : 'Missed items stay'} in your queue until cleared.`
            : allAvailableModesComplete
              ? `Every study mode for ${subjectLabel} is complete.`
              : completionTier === 'perfect'
                ? `Full accuracy on ${subjectLabel}.`
                : completionTier === 'passed'
                  ? `You hit the 75% target with ${correctQuestionCount} of ${sessionLength} right.`
                  : answeredQuestionCount === 0
                    ? 'No questions were answered in this session.'
                    : `You got ${correctQuestionCount} of ${sessionLength} right — ${75 - sessionAccuracy}% short of the 75% target.`

        return (
          <Card
            variant="outlined"
            padding="none"
            className="practice-completion-card"
            data-tier={completionTier}
            data-awarded={hasEarnedReward ? 'true' : undefined}
          >
            <CardContent className="practice-session-complete">
              <div className={`practice-award-crest practice-award-crest--${hasEarnedReward ? 'awarded' : completionTier}`} aria-hidden="true">
                <svg className="practice-award-ring" viewBox="0 0 80 80" fill="none">
                  <circle className="practice-award-ring-outer" cx="40" cy="40" r="36" />
                  <circle className="practice-award-ring-inner" cx="40" cy="40" r="30" />
                  {Array.from({ length: 12 }, (_, tickIndex) => (
                    <line
                      key={tickIndex}
                      className="practice-award-ring-tick"
                      x1="40"
                      y1="3"
                      x2="40"
                      y2="7"
                      transform={`rotate(${tickIndex * 30} 40 40)`}
                    />
                  ))}
                </svg>
                {hasEarnedReward && (
                  <div className="practice-award-sparks">
                    <span />
                    <span />
                    <span />
                    <span />
                    <span />
                    <span />
                  </div>
                )}
                <span className="practice-award-medallion">
                  <Icon
                    name={hasEarnedReward ? 'trophy' : completionTier === 'passed' ? 'check-circle' : isFlashcards ? 'book-open' : 'target'}
                    size={20}
                  />
                </span>
              </div>

              <h2 className="practice-completion-heading">{completionHeadline}</h2>

              <div className="practice-completion-meta">
                <Badge variant={completionTier === 'building' ? 'primary' : 'success'} size="sm">
                  {displaySubject} · {selectedModeLabel}
                </Badge>
                {materialInfo?.title && (
                  <Badge variant="default" size="sm">{materialInfo.title}</Badge>
                )}
                {reviewFilter && (
                  <Badge variant="warning" size="sm">
                    {reviewFilter === 'due' ? 'Due review' : 'Missed review'}
                  </Badge>
                )}
              </div>

              <p className="practice-completion-lead">{completionSummary}</p>

              <section className="practice-score-showcase" aria-label="Session results">
                <div className="practice-score-hero">
                  <div className="practice-score-readout">
                    <strong className={`practice-score-percent is-${completionTier}`}>
                      <AnimatedNumber value={displayScorePercent} suffix="%" duration={780} />
                    </strong>
                    <span className="practice-score-ratio">
                      {isFlashcards
                        ? ratedCardCount > 0
                          ? `${strongRecallCount} / ${ratedCardCount} recalled`
                          : `0 / ${sessionLength} rated`
                        : `${correctQuestionCount} / ${sessionLength} correct`}
                    </span>
                  </div>
                  <div
                    className="practice-accuracy-meter"
                    role="progressbar"
                    aria-label={isFlashcards ? 'Flashcard recall rate' : 'Session accuracy'}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={displayScorePercent}
                  >
                    <div className="practice-accuracy-track">
                      <span
                        className={`practice-accuracy-fill is-${completionTier}`}
                        style={{ width: `${Math.min(100, Math.max(0, displayScorePercent))}%` }}
                      />
                      <span
                        className={`practice-accuracy-target${displayScorePercent >= 75 ? ' is-cleared' : ''}`}
                        style={{ left: '75%' }}
                        aria-hidden="true"
                      />
                    </div>
                    <div className="practice-accuracy-scale" aria-hidden="true">
                      <span>0%</span>
                      <span className={`practice-accuracy-target-label${displayScorePercent >= 75 ? ' is-cleared' : ''}`}>
                        75% target
                      </span>
                      <span>100%</span>
                    </div>
                  </div>
                </div>

                {isFlashcards ? (
                  <div
                    className="practice-completion-breakdown practice-completion-breakdown--flashcards"
                    role="group"
                    aria-label="Flashcard rating breakdown"
                  >
                    <div className={`practice-breakdown-stat${againCardCount > 0 ? ' is-missed' : ''}`}>
                      <strong>{againCardCount}</strong>
                      <span>Forgot</span>
                    </div>
                    <div className={`practice-breakdown-stat${hardCardCount > 0 ? ' is-struggled' : ''}`}>
                      <strong>{hardCardCount}</strong>
                      <span>Struggled</span>
                    </div>
                    <div className={`practice-breakdown-stat${recalledCardCount > 0 ? ' is-correct' : ''}`}>
                      <strong>{recalledCardCount}</strong>
                      <span>Recalled</span>
                    </div>
                    <div className={`practice-breakdown-stat${instantCardCount > 0 ? ' is-instant' : ''}`}>
                      <strong>{instantCardCount}</strong>
                      <span>Instant</span>
                    </div>
                    {unansweredCount > 0 && (
                      <div className="practice-breakdown-stat">
                        <strong>{unansweredCount}</strong>
                        <span>Skipped</span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="practice-completion-breakdown" role="group" aria-label="Answer breakdown">
                    <div className="practice-breakdown-stat is-correct">
                      <strong>{correctQuestionCount}</strong>
                      <span>Correct</span>
                    </div>
                    <div className={`practice-breakdown-stat${incorrectQuestionCount > 0 ? ' is-missed' : ''}`}>
                      <strong>{incorrectQuestionCount}</strong>
                      <span>Missed</span>
                    </div>
                    {unansweredCount > 0 ? (
                      <div className="practice-breakdown-stat">
                        <strong>{unansweredCount}</strong>
                        <span>Unanswered</span>
                      </div>
                    ) : (
                      <div className="practice-breakdown-stat">
                        <strong>{sessionLength}</strong>
                        <span>Questions</span>
                      </div>
                    )}
                  </div>
                )}
              </section>

              {(isFlashcards
                ? (completionTier === 'perfect' || (!reviewFilter && allAvailableModesComplete))
                : (leaderboardSessionId || (!reviewFilter && allAvailableModesComplete))) && (
                <div className="practice-award-rewards">
                  {isFlashcards && completionTier === 'perfect' && (
                    <div className="practice-award-plaque" role="status">
                      <span className="practice-award-plaque-icon" aria-hidden="true">
                        <Icon name="trophy" size={18} />
                      </span>
                      <div className="practice-award-plaque-copy">
                        <strong>Deck cleared cleanly</strong>
                        <span>
                          {instantCardCount === sessionLength
                            ? 'Every card answered on sight'
                            : `${instantCardCount} instant · ${recalledCardCount} recalled`}
                        </span>
                      </div>
                    </div>
                  )}

                  {!isFlashcards && leaderboardSessionId && (
                    sessionBonusPoints !== null ? (
                      <div className="practice-award-plaque" role="status">
                        <span className="practice-award-plaque-icon" aria-hidden="true">
                          <Icon name="trophy" size={18} />
                        </span>
                        <div className="practice-award-plaque-copy">
                          <strong>
                            +<AnimatedNumber value={sessionBonusPoints} duration={650} delay={150} /> leaderboard points
                          </strong>
                          <span>Full-set accuracy bonus (75%+)</span>
                        </div>
                      </div>
                    ) : completingSetBonus ? (
                      <p className="practice-session-review-status" role="status">Checking set bonus…</p>
                    ) : unansweredCount > 0 ? (
                      <p className="practice-session-bonus-note">
                        Answer every question with 75%+ accuracy to unlock the +20-point set bonus.
                      </p>
                    ) : sessionAccuracy < 75 ? (
                      <p className="practice-session-bonus-note">
                        Reach 75% on a full set for the +20-point bonus ({75 - sessionAccuracy}% away this round).
                      </p>
                    ) : null
                  )}

                  {!reviewFilter && allAvailableModesComplete && (
                    <div className="practice-mode-milestone" role="status">
                      <Icon name="star" size={16} aria-hidden="true" />
                      <span>All study modes finished for {displaySubject}</span>
                    </div>
                  )}
                </div>
              )}

              {isFlashcards && weakFlashcards.length > 0 && (
                <section className="practice-weak-card-recommendations" aria-labelledby="practice-weak-card-heading">
                  <h3 id="practice-weak-card-heading">Cards to revisit ({weakFlashcards.length})</h3>
                  <ul className="practice-weak-card-list">
                    {weakFlashcards.slice(0, 4).map(card => (
                      <li key={card.id}>
                        <span className={sessionCardRatings[card.id] === 'again' ? 'is-forgotten' : 'is-struggled'}>
                          {sessionCardRatings[card.id] === 'again' ? 'Forgot' : 'Struggled'}
                        </span>
                        <p>{card.front}</p>
                      </li>
                    ))}
                  </ul>
                  {weakFlashcards.length > 4 && (
                    <p className="practice-weak-card-more">+{weakFlashcards.length - 4} more in this deck.</p>
                  )}
                </section>
              )}

              {isFlashcards && weakFlashcards.length === 0 && unansweredCount > 0 && (
                <p className="practice-session-review-status">
                  Finish the {unansweredCount} skipped {unansweredCount === 1 ? 'card' : 'cards'} to rate the full deck.
                </p>
              )}

              {!isFlashcards && reviewQueue.length > 0 && (
                <p className="practice-session-review-status">
                  {reviewQueue.length} missed {reviewQueue.length === 1 ? 'question' : 'questions'} queued for review
                  {dueReviewCount > 0 ? ` — ${dueReviewCount} due now.` : '.'}
                </p>
              )}

              <div className="practice-session-complete-actions">
                {reviewFilter ? (
                  <Button variant="primary" leftIcon="rotate-ccw" onClick={load}>Practice again</Button>
                ) : canTryAnotherMode ? (
                  <Button variant="primary" rightIcon="arrow-right" onClick={tryAnotherMode}>Try another mode</Button>
                ) : !isFlashcards && reviewQueue.length > 0 ? (
                  <Button variant="primary" onClick={() => openReviewQueue('all')}>
                    Review missed now ({reviewQueue.length})
                  </Button>
                ) : (
                  <Button variant="primary" onClick={browseReviewers}>Choose another reviewer</Button>
                )}

                {!reviewFilter && (
                  <Button variant="outline" leftIcon="rotate-ccw" onClick={load}>
                    Practice again
                  </Button>
                )}

                {!isFlashcards && reviewQueue.length > 0 && (reviewFilter || canTryAnotherMode) && (
                  <Button variant="secondary" onClick={() => openReviewQueue('all')}>
                    Review missed now ({reviewQueue.length})
                  </Button>
                )}

                {!isFlashcards && dueReviewCount > 0 && (
                  <Button variant="outline" onClick={() => openReviewQueue('due')}>
                    Review due ({dueReviewCount})
                  </Button>
                )}

                {(reviewFilter || canTryAnotherMode || (!isFlashcards && reviewQueue.length > 0)) && (
                  <Button variant="secondary" onClick={browseReviewers}>Choose another reviewer</Button>
                )}
              </div>
            </CardContent>
          </Card>
        )
      })()}

      {/* Flashcards Mode */}
      {!loading && !empty && !done && mode === 'flashcards' && currentCard && (
        <Card key={`${mode}-${idx}`} variant="elevated" className="practice-question-card">
          <CardContent className="practice-question-content">
            <div className="practice-question-meta">
              <Badge variant="primary" size="md">{displaySubject}</Badge>
              {!currentCard.last_reviewed_at ? (
                <Badge variant="primary" size="sm">New</Badge>
              ) : isCardDue(currentCard) ? (
                <Badge variant="warning" size="sm" dot>Due for review</Badge>
              ) : currentCard.next_review_at ? (
                <Badge variant="default" size="sm">Next: {new Date(currentCard.next_review_at).toLocaleDateString()}</Badge>
              ) : null}
              {(currentCard.repetitions ?? 0) > 0 && (
                <Badge variant="default" size="sm">Seen {currentCard.repetitions}×</Badge>
              )}
            </div>
            <div className={`practice-flashcard${reveal ? ' is-revealed' : ''}`}>
              <Icon name={reveal ? 'sparkles' : 'help-circle'} size={30} aria-hidden="true" />
              <div className="practice-flashcard-label">{reveal ? 'Answer' : 'Question'}</div>
              <p className="practice-flashcard-text">{reveal ? currentCard.back : currentCard.front}</p>
              {!reveal && <p className="practice-flashcard-hint">Answer from memory before showing the answer.</p>}
            </div>
            <SavedStudyHint hint={currentCard.hint} />
            <div className="practice-answer-actions">
              <Button variant="secondary" size="lg" leftIcon={reveal ? 'chevron-left' : 'eye'} onClick={() => setReveal(r => !r)}>
                {reveal ? 'Show Question' : 'Show Answer'}
              </Button>
              {!reveal && (
                <Button variant="outline" size="lg" rightIcon="chevron-right" onClick={next}>
                  Skip card
                </Button>
              )}
            </div>
            {reveal && (
              <div className="practice-rating-group">
                <p className="practice-rating-hint">How well did you remember the answer?</p>
                <div className="practice-rating-actions">
                  <Button variant="secondary" className="practice-rating-option--forgot" size="lg" onClick={() => rateCard('again')}>Forgot</Button>
                  <Button variant="secondary" className="practice-rating-option--struggled" size="lg" onClick={() => rateCard('hard')}>Struggled</Button>
                  <Button variant="secondary" className="practice-rating-option--recalled" size="lg" onClick={() => rateCard('good')}>Recalled</Button>
                  <Button variant="primary" className="practice-rating-option--instant" size="lg" onClick={() => rateCard('easy')}>Instant</Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* MCQ Mode */}
      {!loading && !empty && !done && current && mode === 'mcq' && (
        <Card key={`${mode}-${idx}`} variant="elevated" className="practice-question-card">
          <CardContent className="practice-question-content">
            <div className="practice-question-meta">
              <Badge variant="default" size="sm">{displaySubject}</Badge>
            </div>

            <h3 className="practice-question-heading">{(current.question as McqQuestion).stem}</h3>
            <SavedStudyHint hint={current.hint} />

            <fieldset className="practice-answer-fieldset">
              <legend className="practice-visually-hidden">
                Question {idx + 1} of {items.length}: Choose the best answer
              </legend>
              <div className="practice-answer-options">
                {(current.question as McqQuestion).options.map((opt, i) => {
                  const correct = i === (current.answer as McqAnswer).correctIndex
                  const answerState = feedback
                    ? correct ? 'correct' : selected === i ? 'incorrect' : 'dimmed'
                    : selected === i ? 'selected' : 'default'

                  return (
                    <label
                      key={i}
                      className="practice-answer-option"
                      data-state={answerState}
                      style={{ cursor: feedback ? 'default' : 'pointer' }}
                    >
                      <input type="radio" name={`mcq-${current.id}`} checked={selected === i} onChange={() => !feedback && setSelected(i)} disabled={!!feedback} />
                      <span className="practice-answer-letter">{String.fromCharCode(65 + i)}</span>
                      <span className="practice-answer-copy">{opt}</span>
                      {feedback && correct && <Icon name="check-circle" size={18} style={{ color: 'var(--success)' }} />}
                      {feedback && selected === i && !correct && <Icon name="x-circle" size={18} style={{ color: 'var(--danger)' }} />}
                    </label>
                  )
                })}
              </div>
            </fieldset>

            {!feedback && (
              <div className="practice-submit-actions">
                <Button variant="primary" size="lg" onClick={submitMcq} disabled={selected == null} fullWidth style={{ maxWidth: 240 }}>Check answer</Button>
              </div>
            )}

            {feedback && (
              <div className="practice-feedback" data-correct={feedback.correct} role="status" aria-live="polite" aria-atomic="true">
                <div className="practice-feedback-icon">
                  <Icon name={feedback.correct ? 'check-circle' : 'x-circle'} size={22} />
                </div>
                <div className="practice-feedback-copy">
                  <div className="practice-feedback-title">
                    {feedback.correct ? 'Correct.' : 'Incorrect.'}
                  </div>
                  <div className="practice-feedback-rationale">
                    <div className="practice-feedback-text">
                      <strong>Rationale:</strong> {feedback.text}
                    </div>
                    {rationaleReadButton(feedback.text)}
                  </div>
                </div>
              </div>
            )}
            {feedback && <QuestionSourcePanel key={current.id} item={current} />}
            {feedback && <AiHelper contextText={questionContext()} materialId={current.material_id} program={program.key} subject={subject} itemKey={current.id} />}
            {feedback && (
              <div className="practice-submit-actions practice-submit-actions--continue">
                <Button variant="primary" size="lg" rightIcon="chevron-right" onClick={next} fullWidth style={{ maxWidth: 240 }}>Next question</Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Pharmaceutical Calculation Mode */}
      {!loading && !empty && !done && current && mode === 'calculation' && (
        <Card key={`${mode}-${idx}`} variant="elevated" className="practice-question-card">
          <CardContent className="practice-question-content">
            <div className="practice-question-meta">
              <Badge variant="primary" size="md">{displaySubject} · Pharmaceutical Calculations</Badge>
            </div>

            <div className="practice-content-block">
              <div className="practice-prompt">{(current.question as CalculationQuestion).stem}</div>
            </div>
            <SavedStudyHint hint={current.hint} />

            <div className="practice-content-block">
              <label htmlFor="calculation-input" className="practice-field-label">
                Your Answer ({(current.question as CalculationQuestion).resultUnit})
              </label>
              <div className="practice-calculation-input">
                <input
                  id="calculation-input"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  value={calculationInput}
                  onChange={event => setCalculationInput(event.currentTarget.value)}
                  disabled={!!feedback}
                  className="practice-answer-input"
                  aria-describedby={feedback ? 'practice-feedback' : undefined}
                />
                <span className="practice-calculation-unit" aria-hidden="true">
                  {(current.question as CalculationQuestion).resultUnit}
                </span>
              </div>
              <p className="practice-instruction">Enter a numeric answer. The formula and worked rationale appear after you check it.</p>
              {!feedback && (
                <details className="practice-calculator">
                  <summary>
                    <Icon name="calculator" size={16} />
                    Open scientific calculator
                  </summary>
                  <div className="practice-calculator-body">
                    <input
                      type="text"
                      value={calculationExpression}
                      onChange={event => {
                        setCalculationExpression(event.currentTarget.value)
                        setCalculationResult('')
                      }}
                      className="practice-calculator-expression"
                      aria-label="Calculator expression"
                      placeholder="Example: 500 × 0.25"
                    />
                    <output className="practice-calculator-result" aria-live="polite">
                      {calculationResult || '—'}
                    </output>
                    <div className="practice-calculator-functions" aria-label="Scientific calculator functions">
                      {['sin(', 'cos(', 'tan(', 'sqrt(', 'ln(', 'log(', 'abs(', 'exp(', 'pi', '^', '(', ')'].map(key => (
                        <button key={key} type="button" onClick={() => appendCalculationKey(key)}>{key === 'pi' ? 'π' : key}</button>
                      ))}
                    </div>
                    <div className="practice-calculator-grid" aria-label="Calculator">
                      {['C', '(', ')', 'back', '7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '-', '0', '.', '=', '+'].map(key => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => key === '=' ? calculateInlineExpression() : appendCalculationKey(key)}
                          aria-label={key === 'back' ? 'Backspace' : key}
                        >
                          {key === 'back' ? '⌫' : key}
                        </button>
                      ))}
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={useCalculationResult}
                      disabled={!calculationResult || !Number.isFinite(Number(calculationResult))}
                    >
                      Use result in answer
                    </Button>
                  </div>
                </details>
              )}
            </div>

            <div className="practice-submit-actions">
              {!feedback && (
                <Button
                  variant="primary"
                  size="lg"
                  onClick={submitCalculation}
                  disabled={!calculationInput.trim() || !Number.isFinite(Number(calculationInput))}
                  fullWidth
                  style={{ maxWidth: 240 }}
                >
                  Check answer
                </Button>
              )}
              {feedback && (
                <Button variant="primary" size="lg" rightIcon="chevron-right" onClick={next} fullWidth style={{ maxWidth: 240 }}>
                  Next question
                </Button>
              )}
            </div>

            {feedback && (
              <div className="practice-feedback" data-correct={feedback.correct} id="practice-feedback" role="status" aria-live="polite" aria-atomic="true">
                <div className="practice-feedback-icon">
                  <Icon name={feedback.correct ? 'check-circle' : 'x-circle'} size={22} />
                </div>
                <div className="practice-feedback-copy">
                  <div className="practice-feedback-title">
                    {feedback.correct ? 'Correct.' : 'Incorrect.'}
                  </div>
                  {!feedback.correct && (
                    <div className="practice-feedback-text">
                      <strong>Correct answer:</strong>{' '}
                      {formatCalculationValue(current.answer as CalculationAnswer)}{' '}
                      {(current.question as CalculationQuestion).resultUnit}
                    </div>
                  )}
                  <div className="practice-feedback-rationale">
                    <div className="practice-feedback-text">
                      <strong>{feedback.correct ? 'Rationale:' : 'Step-by-step solution:'}</strong> {feedback.text}
                      <br />
                      <strong>Formula:</strong> {(current.question as CalculationQuestion).formula}
                    </div>
                    {rationaleReadButton(feedback.text)}
                  </div>
                </div>
              </div>
            )}
            {feedback && <QuestionSourcePanel key={current.id} item={current} />}
            {feedback && <AiHelper contextText={questionContext()} materialId={current.material_id} program={program.key} subject={subject} itemKey={current.id} />}
          </CardContent>
        </Card>
      )}

      {/* Diagnosis Mode */}
      {!loading && !empty && !done && current && mode === 'diagnosis' && (
        <Card key={`${mode}-${idx}`} variant="elevated" className="practice-question-card">
          <CardContent className="practice-question-content">
            <div className="practice-question-meta">
              <Badge variant="primary" size="md">{displaySubject} · Clinical &amp; Concept Diagnosis</Badge>
            </div>

            <div className="practice-content-block">
              <div className="practice-field-label">Scenario</div>
              <div className="practice-context">{(current.question as DiagnosisQuestion).scenario}</div>
            </div>

            <div className="practice-content-block">
              <div className="practice-field-label">Prompt</div>
              <div className="practice-prompt">{(current.question as DiagnosisQuestion).prompt}</div>
            </div>
            <SavedStudyHint hint={current.hint} />

            <div className="practice-content-block">
              <label htmlFor="diagnosis-input" className="practice-field-label">Your Identification</label>
              <input
                id="diagnosis-input"
                value={diagInput}
                onChange={e => setDiagInput(e.target.value)}
                placeholder="Identify the drug class, mechanism, disease, principle, or pharmacy law..."
                disabled={!!feedback}
                className="practice-answer-input"
                aria-describedby={feedback ? 'practice-feedback' : undefined}
              />
            </div>

            <div className="practice-submit-actions">
              {!feedback && (
                <Button variant="primary" size="lg" onClick={submitDiagnosis} disabled={!diagInput} fullWidth style={{ maxWidth: 240 }}>Check answer</Button>
              )}
              {feedback && (
                <Button variant="primary" size="lg" rightIcon="chevron-right" onClick={next} fullWidth style={{ maxWidth: 240 }}>Next question</Button>
              )}
            </div>

            {feedback && (
              <div className="practice-feedback" data-correct={feedback.correct} id="practice-feedback" role="status" aria-live="polite" aria-atomic="true">
                <div className="practice-feedback-icon">
                  <Icon name={feedback.correct ? 'check-circle' : 'x-circle'} size={22} />
                </div>
                <div className="practice-feedback-copy">
                  <div className="practice-feedback-title">
                    {feedback.correct ? 'Correct.' : 'Incorrect.'}
                  </div>
                  <div className="practice-feedback-rationale">
                    <div className="practice-feedback-text">
                      <strong>Rationale / Expected:</strong> {feedback.text}
                    </div>
                    {rationaleReadButton(feedback.text)}
                  </div>
                </div>
              </div>
            )}
            {feedback && <QuestionSourcePanel key={current.id} item={current} />}
            {feedback && <AiHelper contextText={questionContext()} materialId={current.material_id} program={program.key} subject={subject} itemKey={current.id} />}
          </CardContent>
        </Card>
      )}

      {/* Sequence Mode */}
      {!loading && !empty && !done && current && mode === 'sequence' && (
        <Card key={`${mode}-${idx}`} variant="elevated" className="practice-question-card">
          <CardContent className="practice-question-content">
            <div className="practice-question-meta">
              <Badge variant="primary" size="md">{displaySubject} · Priority &amp; Sequence Ordering</Badge>
            </div>

            <h3 className="practice-question-heading">{(current.question as SequenceQuestion).prompt}</h3>
            <p className="practice-instruction">Arrange the clinical, dispensing, or procedural steps in the correct priority order (top = first).</p>
            <SavedStudyHint hint={current.hint} />

            <div className="practice-sequence-list">
              {seqOrder.map((item, i) => (
                <div key={item + i} className="practice-sequence-item" style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  padding: '14px 16px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--panel-2)', gap: 12
                }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1 }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 36, height: 36, borderRadius: '50%', background: 'var(--primary)', color: 'var(--on-primary)', fontWeight: 700, fontSize: 14, flexShrink: 0 }}>{i + 1}</span>
                    <span style={{ fontSize: 15 }}>{item}</span>
                  </span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <Button variant="ghost" size="icon" onClick={() => !feedback && moveSeq(i, -1)} disabled={i === 0 || !!feedback} aria-label="Move up"><Icon name="chevron-up" size={16} aria-hidden="true" /></Button>
                    <Button variant="ghost" size="icon" onClick={() => !feedback && moveSeq(i, 1)} disabled={i === seqOrder.length - 1 || !!feedback} aria-label="Move down"><Icon name="chevron-down" size={16} aria-hidden="true" /></Button>
                  </div>
                </div>
              ))}
            </div>

            <div className="practice-submit-actions">
              {!feedback && (
                <Button variant="primary" size="lg" onClick={submitSequence} fullWidth style={{ maxWidth: 240 }}>Check order</Button>
              )}
              {feedback && (
                <Button variant="primary" size="lg" rightIcon="chevron-right" onClick={next} fullWidth style={{ maxWidth: 240 }}>Next question</Button>
              )}
            </div>

            {feedback && (
              <div className="practice-feedback" data-correct={feedback.correct} role="status" aria-live="polite" aria-atomic="true">
                <div className="practice-feedback-icon">
                  <Icon name={feedback.correct ? 'check-circle' : 'x-circle'} size={22} />
                </div>
                <div className="practice-feedback-copy">
                    <div className="practice-feedback-title">
                      {feedback.correct ? 'Correct order.' : 'Incorrect order.'}
                    </div>
                    <div className="practice-feedback-rationale">
                      <div className="practice-feedback-text">
                        <strong>Rationale:</strong> {feedback.text}
                      </div>
                      {rationaleReadButton(feedback.text)}
                    </div>
                    {!feedback.correct && (
                      <div className="practice-correct-answer">
                        <strong style={{ color: 'var(--success)' }}>Correct order:</strong> <span style={{ marginLeft: 8 }}>{(current.answer as SequenceAnswer).order.join(' → ')}</span>
                      </div>
                    )}
                </div>
              </div>
            )}
            {feedback && <QuestionSourcePanel key={current.id} item={current} />}
            {feedback && <AiHelper contextText={questionContext()} materialId={current.material_id} program={program.key} subject={subject} itemKey={current.id} />}
          </CardContent>
        </Card>
      )}

      {/* Identification Mode (course track) */}
      {!loading && !empty && !done && current && mode === 'identification' && (
        <Card key={`${mode}-${idx}`} variant="elevated" className="practice-question-card">
          <CardContent className="practice-question-content">
            <div className="practice-question-meta">
              <Badge variant="primary" size="md">{displaySubject} · Identification</Badge>
            </div>

            {(current.question as DiagnosisQuestion).scenario && (
              <div className="practice-content-block">
                <div className="practice-field-label">Context</div>
                <div className="practice-context">
                  {(current.question as DiagnosisQuestion).scenario}
                </div>
              </div>
            )}

            <div className="practice-content-block practice-content-block--identification-prompt">
              <div className="practice-prompt practice-prompt--identification">
                {(current.question as DiagnosisQuestion).prompt}
              </div>
            </div>
            <SavedStudyHint hint={current.hint} />

            <div className="practice-content-block">
              <label htmlFor="identification-input" className="practice-field-label">Your Answer</label>
              <input
                id="identification-input"
                value={diagInput}
                onChange={e => setDiagInput(e.target.value)}
                placeholder="Type the term or concept you identify..."
                disabled={!!feedback}
                className="practice-answer-input"
                aria-describedby={feedback ? 'practice-feedback' : undefined}
              />
            </div>

            <div className="practice-submit-actions">
              {!feedback && (
                <Button variant="primary" size="lg" onClick={submitIdentification} disabled={!diagInput} fullWidth style={{ maxWidth: 240 }}>Check answer</Button>
              )}
              {feedback && (
                <Button variant="primary" size="lg" rightIcon="chevron-right" onClick={next} fullWidth style={{ maxWidth: 240 }}>Next question</Button>
              )}
            </div>

            {feedback && (
              <div className="practice-feedback" data-correct={feedback.correct} id="practice-feedback" role="status" aria-live="polite" aria-atomic="true">
                <div className="practice-feedback-icon">
                  <Icon name={feedback.correct ? 'check-circle' : 'x-circle'} size={22} />
                </div>
                <div className="practice-feedback-copy">
                    <div className="practice-feedback-title">
                      {feedback.correct ? 'Correct.' : 'Incorrect.'}
                    </div>
                    <div className="practice-feedback-rationale">
                      <div className="practice-feedback-text">
                        <strong>Rationale / Expected:</strong> {feedback.text}
                      </div>
                      {rationaleReadButton(feedback.text)}
                    </div>
                </div>
              </div>
            )}
            {feedback && <QuestionSourcePanel key={current.id} item={current} />}
            {feedback && <AiHelper contextText={questionContext()} materialId={current.material_id} program={program.key} subject={subject} itemKey={current.id} />}
          </CardContent>
        </Card>
      )}

      {/* Enumeration Mode (course track) */}
      {!loading && !empty && !done && current && mode === 'enumeration' && (
        <Card key={`${mode}-${idx}`} variant="elevated" className="practice-question-card">
          <CardContent className="practice-question-content">
            <div className="practice-question-meta">
              <Badge variant="primary" size="md">{displaySubject} · Enumeration</Badge>
            </div>

            <div className="practice-content-block practice-content-block--enumeration-prompt">
              <div className="practice-prompt practice-prompt--enumeration">
                {(current.question as DiagnosisQuestion).prompt}
              </div>
            </div>
            <SavedStudyHint hint={current.hint} />

            <div className="practice-content-block">
              <span className="practice-field-label">Your answers</span>
              <div className="practice-enumeration-inputs">
                {Array.from({ length: requestedEnumerationCount }, (_, answerIndex) => (
                  <input
                    key={answerIndex}
                    type="text"
                    value={diagInput.split('\n')[answerIndex] || ''}
                    onChange={event => updateEnumerationAnswer(answerIndex, event.currentTarget.value)}
                    placeholder={`Answer ${answerIndex + 1}`}
                    aria-label={`Answer ${answerIndex + 1}`}
                    aria-describedby={feedback ? 'practice-feedback' : undefined}
                    disabled={!!feedback}
                    className="practice-answer-input"
                  />
                ))}
              </div>
              <p className="practice-instruction">Enter one answer in each box; order doesn’t matter.</p>
              {enumerationCountMismatch && (
                <p className="practice-enumeration-warning" role="alert">
                  This question requests {requestedEnumerationCount} items, but its saved answer key contains {enumerationItems.length}. Regenerate the enumeration study set to answer it.
                </p>
              )}
            </div>

            <div className="practice-submit-actions">
              {!feedback && (
                <Button variant="primary" size="lg" onClick={submitEnumeration} disabled={!diagInput.trim() || enumerationCountMismatch} fullWidth style={{ maxWidth: 240 }}>Check answers</Button>
              )}
              {feedback && (
                <Button variant="primary" size="lg" rightIcon="chevron-right" onClick={next} fullWidth style={{ maxWidth: 240 }}>Next question</Button>
              )}
            </div>

            {feedback && (
              <div className="practice-feedback" data-correct={feedback.correct} id="practice-feedback" role="status" aria-live="polite" aria-atomic="true">
                <div className="practice-feedback-icon">
                  <Icon name={feedback.correct ? 'check-circle' : 'x-circle'} size={22} />
                </div>
                <div className="practice-feedback-copy">
                    <div className="practice-feedback-title">
                      {feedback.correct ? 'Correct — all items listed.' : 'Incorrect — check the expected list.'}
                    </div>
                    <div className="practice-feedback-text">
                      <strong>Expected items:</strong>
                      <ul className="practice-enumeration-expected-list">
                        {enumerationItems.map((item, itemIndex) => (
                          <li key={`${item}-${itemIndex}`}>{item}</li>
                        ))}
                      </ul>
                      {current.rationale && (
                        <div className="practice-feedback-rationale practice-enumeration-rationale">
                          <div><strong>Rationale:</strong> {current.rationale}</div>
                          {rationaleReadButton(current.rationale)}
                        </div>
                      )}
                    </div>
                </div>
              </div>
            )}
            {feedback && <QuestionSourcePanel key={current.id} item={current} />}
            {feedback && <AiHelper contextText={questionContext()} materialId={current.material_id} program={program.key} subject={subject} itemKey={current.id} />}
          </CardContent>
        </Card>
      )}

      {!loading && !empty && !done && !feedback && !reveal && (current || currentCard) && (
        <section className="practice-hint-panel" aria-label="Study hints">
          {hints.length > 0 && (
            <ol className="practice-hint-list" aria-live="polite">
              {hints.map((hint, index) => <li key={`${index}-${hint}`}>{hint}</li>)}
            </ol>
          )}
          <Button
            variant="secondary"
            size="sm"
            leftIcon="lightbulb"
            onClick={requestHint}
            loading={hintLoading}
            disabled={hints.length >= 2}
          >
            {hintLoading ? 'Thinking…' : hints.length >= 2 ? 'No more hints' : hints.length ? 'Get another hint' : 'Get a hint'}
          </Button>
        </section>
      )}
      {levelUp != null && <LevelUpCelebration level={levelUp} onClose={() => setLevelUp(null)} />}
      </div>
      {showCompanion && <aside className="practice-companion" aria-label="Study with Dr. Hoot">
        <LiloSpeechPanel
          text={speechText}
          nextQuestionToken={nextQuestionToken}
          reaction={feedback?.correct === false ? 'laughing' : undefined}
          answerCorrect={feedback?.correct}
          answerText={correctAnswerText}
          muted={liloMuted}
          onMutedChange={setLiloMuted}
          readyPromptOpen={readyPromptOpen}
          announceReadyPrompt={readyPromptOpen && !readyPromptAnnounced}
          onReadyPromptAnnounced={markReadyPromptAnnounced}
          onReadyPromptResponse={closeReadyPrompt}
        />
      </aside>}
      </>)}
      {modeTabs.filter(tab => tab.value !== mode).map(tab => (
        <div key={tab.value} role="tabpanel" id={`panel-${tab.value}`} aria-labelledby={`tab-${tab.value}`} hidden />
      ))}
    </div>
    </div>
  )
}