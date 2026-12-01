import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Icon,
  Button,
  Badge,
  Tabs,
  ProgressBar,
  EmptyState,
  useToast,
  type IconName,
} from '@/components/ui'
import { WorkspacePageHeader } from '@/components/WorkspacePageHeader'
import {
  listOfflineReviewers,
  getOfflineReviewer,
  removeOfflineReviewer,
  type OfflineReviewer,
  type OfflineReviewerMeta,
} from '@/lib/offline'
import type { PracticeItem } from '@/types'

type ReaderTab = 'material' | 'flashcards' | 'practice'

function formatBytes(bytes: number | null): string {
  if (!bytes) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function practiceTypeLabel(type: PracticeItem['type']): string {
  switch (type) {
    case 'mcq':
      return 'Multiple choice'
    case 'diagnosis':
      return 'Diagnosis'
    case 'sequence':
      return 'Sequence'
    case 'calculation':
      return 'Calculation'
    case 'enumeration':
      return 'Enumeration'
    case 'identification':
      return 'Identification'
    case 'flashcard_drill':
      return 'Recall drill'
    default:
      return 'Practice'
  }
}

function PracticeQuestion({ item }: { item: PracticeItem }) {
  const [revealed, setRevealed] = useState(false)
  const question = item.question as Record<string, unknown>
  const answer = item.answer as Record<string, unknown>

  return (
    <div className="offline-practice-item">
      <div className="offline-practice-head">
        <Badge variant="default" size="sm">{practiceTypeLabel(item.type)}</Badge>
        {item.difficulty && <span className="offline-practice-difficulty">{item.difficulty}</span>}
      </div>
      <div className="offline-practice-question">
        {item.type === 'mcq' && (
          <>
            <p className="offline-practice-stem">{(question.stem as string) || 'Question'}</p>
            <ul className="offline-practice-options">
              {((question.options as string[]) || []).map((option, index) => (
                <li
                  key={index}
                  className={
                    revealed && (answer.correctIndex as number) === index
                      ? 'is-correct'
                      : revealed && item.type === 'mcq' && (answer.correctIndex as number) !== index
                        ? ''
                        : ''
                  }
                >
                  <span className="offline-practice-option-key">{String.fromCharCode(65 + index)}</span>
                  {option}
                  {revealed && (answer.correctIndex as number) === index && (
                    <Icon name="check" size={15} />
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
        {item.type === 'diagnosis' && (
          <>
            <p className="offline-practice-stem">{(question.scenario as string) || 'Scenario'}</p>
            <p className="offline-practice-prompt">{(question.prompt as string) || 'Prompt'}</p>
          </>
        )}
        {item.type === 'sequence' && (
          <>
            <p className="offline-practice-stem">{(question.prompt as string) || 'Prompt'}</p>
            <p className="offline-practice-prompt">
              Order: {((question.items as string[]) || []).join(' → ')}
            </p>
          </>
        )}
        {item.type === 'calculation' && (
          <>
            <p className="offline-practice-stem">{(question.stem as string) || 'Question'}</p>
            {(question.formula as string) && (
              <p className="offline-practice-prompt">Formula: {question.formula as string}</p>
            )}
          </>
        )}
        {(item.type === 'enumeration' || item.type === 'identification' || item.type === 'flashcard_drill') && (
          <p className="offline-practice-stem">
            {(question.prompt as string) || (question.stem as string) || 'Recall the answer'}
          </p>
        )}
        {!['mcq', 'diagnosis', 'sequence', 'calculation', 'enumeration', 'identification', 'flashcard_drill'].includes(item.type) && (
          <pre className="offline-practice-raw">{JSON.stringify(question, null, 2)}</pre>
        )}
      </div>

      <div className="offline-practice-answer">
        <Button variant="outline" size="sm" leftIcon={revealed ? 'eye-off' : 'eye'} onClick={() => setRevealed(v => !v)}>
          {revealed ? 'Hide answer' : 'Reveal answer'}
        </Button>
        {revealed && (
          <div className="offline-practice-revealed">
            {item.rationale && <p className="offline-practice-rationale">{item.rationale}</p>}
            <p className="offline-practice-answer-text">
              <strong>Answer: </strong>
              {renderAnswerText(item)}
            </p>
          </div>
        )}
      </div>
    </div>
  )
}

function renderAnswerText(item: PracticeItem): string {
  const answer = item.answer as Record<string, unknown>
  switch (item.type) {
    case 'mcq': {
      const index = answer.correctIndex as number
      const options = (item.question as Record<string, unknown>).options as string[]
      return options?.[index] ?? String(index)
    }
    case 'diagnosis':
      return (answer.expected as string) || '—'
    case 'sequence':
      return ((answer.order as string[]) || []).join(' → ')
    case 'calculation':
      return `${answer.value} ${answer.resultUnit || ''}`.trim()
    case 'enumeration':
      return ((answer.items as string[]) || []).join(' · ')
    default:
      return JSON.stringify(answer)
  }
}

function FlashcardDrill({ cards }: { cards: OfflineReviewer['flashcards'] }) {
  const [index, setIndex] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const card = cards[index]

  useEffect(() => {
    setFlipped(false)
  }, [index])

  if (!card) {
    return <EmptyState icon="book-open" title="No flashcards" description="This reviewer has no generated flashcards to drill offline." />
  }

  const go = (delta: number) => {
    setIndex(current => (current + delta + cards.length) % cards.length)
  }

  return (
    <div className="offline-flashcard-drill">
      <div className="offline-flashcard-progress">
        <span>{index + 1} of {cards.length}</span>
        <ProgressBar value={((index + 1) / cards.length) * 100} />
      </div>
      <button
        type="button"
        className={`offline-flashcard${flipped ? ' is-flipped' : ''}`}
        onClick={() => setFlipped(v => !v)}
        aria-label={flipped ? 'Show front' : 'Show answer'}
      >
        <span className="offline-flashcard-face offline-flashcard-front">
          <span className="offline-flashcard-label">Question</span>
          <span className="offline-flashcard-text">{card.front}</span>
        </span>
        <span className="offline-flashcard-face offline-flashcard-back">
          <span className="offline-flashcard-label">Answer</span>
          <span className="offline-flashcard-text">{card.back}</span>
          {card.hint && <span className="offline-flashcard-hint">Hint: {card.hint}</span>}
        </span>
      </button>
      <div className="offline-flashcard-controls">
        <Button variant="outline" size="sm" leftIcon="chevron-left" onClick={() => go(-1)} disabled={cards.length < 2}>
          Previous
        </Button>
        <span className="offline-flashcard-flip-hint">Tap card to flip</span>
        <Button variant="outline" size="sm" rightIcon="chevron-right" onClick={() => go(1)} disabled={cards.length < 2}>
          Next
        </Button>
      </div>
    </div>
  )
}

function MaterialView({ reviewer, objectUrl }: { reviewer: OfflineReviewer; objectUrl: string | null }) {
  const [showText, setShowText] = useState(false)
  const mime = reviewer.mimeType || ''
  const isImage = mime.startsWith('image/')
  const isPdf = mime === 'application/pdf'
  const hasRenderableFile = Boolean(reviewer.fileBlob) && (isImage || isPdf)

  return (
    <div className="offline-material">
      <div className="offline-material-toolbar">
        <span className="offline-material-meta">
          <Icon name="file-text" size={15} />
          {reviewer.sourceFilename || reviewer.title}
          {reviewer.fileSize ? ` · ${formatBytes(reviewer.fileSize)}` : ''}
        </span>
        {(isPdf || reviewer.extractedText) && (
          <Button
            variant={showText ? 'primary' : 'outline'}
            size="sm"
            leftIcon={showText ? 'file-text' : 'eye'}
            onClick={() => setShowText(v => !v)}
          >
            {showText ? 'Show document' : 'Read text'}
          </Button>
        )}
      </div>

      {showText && reviewer.extractedText ? (
        <pre className="offline-material-text">{reviewer.extractedText}</pre>
      ) : hasRenderableFile && objectUrl ? (
        isImage ? (
          <img className="offline-material-image" src={objectUrl} alt={reviewer.title} />
        ) : (
          <iframe className="offline-material-frame" src={objectUrl} title={reviewer.title} />
        )
      ) : (
        <EmptyState
          icon="file-text"
          title="Text-only offline copy"
          description="This document's file isn't rendered offline, but its extracted text is saved. Use “Read text” to review it."
          action={reviewer.extractedText ? { label: 'Read text', variant: 'primary', onClick: () => setShowText(true) } : undefined}
        />
      )}
    </div>
  )
}

export default function OfflineReviewPage() {
  const navigate = useNavigate()
  const { addToast } = useToast()
  const [metas, setMetas] = useState<OfflineReviewerMeta[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [reviewer, setReviewer] = useState<OfflineReviewer | null>(null)
  const [activeTab, setActiveTab] = useState<ReaderTab>('material')
  const [objectUrl, setObjectUrl] = useState<string | null>(null)
  const [removingId, setRemovingId] = useState<string | null>(null)

  const loadMetas = async () => {
    try {
      setMetas(await listOfflineReviewers())
    } catch {
      addToast({ type: 'error', title: 'Could not load offline materials', message: 'Check your browser storage and try again.' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadMetas()
  }, [])

  useEffect(() => {
    let active = true
    if (!selectedId) {
      setReviewer(null)
      setObjectUrl(null)
      return
    }
    void getOfflineReviewer(selectedId)
      .then(result => {
        if (!active) return
        setReviewer(result)
      })
      .catch(() => {
        if (active) addToast({ type: 'error', title: 'Could not open offline material' })
      })
    return () => {
      active = false
    }
  }, [selectedId, addToast])

  useEffect(() => {
    if (!reviewer?.fileBlob) {
      setObjectUrl(null)
      return
    }
    const url = URL.createObjectURL(reviewer.fileBlob)
    setObjectUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [reviewer])

  const selectedMeta = useMemo(
    () => metas.find(meta => meta.id === selectedId) || null,
    [metas, selectedId],
  )

  const handleRemove = async (id: string) => {
    try {
      await removeOfflineReviewer(id)
      setRemovingId(null)
      if (selectedId === id) setSelectedId(null)
      await loadMetas()
      addToast({ type: 'success', title: 'Removed from offline', message: 'This material is no longer saved for offline review.' })
    } catch {
      setRemovingId(null)
      addToast({ type: 'error', title: 'Could not remove offline material' })
    }
  }

  const tabs = [
    { value: 'material', label: 'Material', icon: 'file-text' as IconName },
    { value: 'flashcards', label: 'Flashcards', icon: 'book-open' as IconName, count: reviewer?.flashcardCount || 0 },
    { value: 'practice', label: 'Practice', icon: 'target' as IconName, count: reviewer?.practiceCount || 0 },
  ]

  return (
    <div className="container workspace-page offline-page">
      <WorkspacePageHeader
        eyebrow="OFFLINE"
        index="REVIEW"
        title={<>Study offline, <em>anywhere.</em></>}
        description="Materials you save for offline stay on this device. Review the document, flashcards, and practice questions without a connection."
        action={
          <Button leftIcon="upload" onClick={() => navigate('/reviewers')}>
            Add materials
          </Button>
        }
      />

      <div className="offline-banner" role="status">
        <Icon name="download" size={18} />
        <span>Offline mode — reviewing saved materials from this device. No connection needed.</span>
      </div>

      {loading ? (
        <p className="offline-loading">Loading your offline materials…</p>
      ) : metas.length === 0 ? (
        <EmptyState
          icon="download"
          title="Nothing saved for offline yet"
          description="Open My Reviewers and download the materials you want to study without a connection."
          action={{ label: 'Browse reviewers', variant: 'primary', onClick: () => navigate('/reviewers') }}
        />
      ) : !selectedMeta ? (
        <div className="offline-grid">
          {metas.map(meta => (
            <article className="offline-card" key={meta.id}>
              <div className="offline-card-head">
                <span className="offline-card-icon"><Icon name="file-text" size={20} /></span>
                <div className="offline-card-copy">
                  <strong>{meta.title}</strong>
                  <span>{meta.folderName || meta.subject}</span>
                </div>
                {meta.hasFile && <Badge variant="default" size="sm">File saved</Badge>}
              </div>
              <div className="offline-card-stats">
                <span><Icon name="book-open" size={14} /> {meta.flashcardCount} cards</span>
                <span><Icon name="target" size={14} /> {meta.practiceCount} questions</span>
              </div>
              <p className="offline-card-date">Saved {new Date(meta.downloadedAt).toLocaleDateString()}</p>
              <div className="offline-card-actions">
                <Button variant="primary" size="sm" leftIcon="book-open" onClick={() => setSelectedId(meta.id)}>
                  Review offline
                </Button>
                {removingId === meta.id ? (
                  <>
                    <Button variant="danger" size="sm" onClick={() => void handleRemove(meta.id)}>Confirm</Button>
                    <Button variant="ghost" size="sm" onClick={() => setRemovingId(null)}>Cancel</Button>
                  </>
                ) : (
                  <Button variant="outline" size="sm" leftIcon="trash" onClick={() => setRemovingId(meta.id)}>
                    Remove
                  </Button>
                )}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="offline-reader">
          <div className="offline-reader-backrow">
            <Button variant="ghost" leftIcon="arrow-left" onClick={() => setSelectedId(null)}>
              All offline materials
            </Button>
          </div>
          <div className="offline-reader-head">
            <div>
              <h2>{reviewer?.title || selectedMeta.title}</h2>
              <p>{reviewer?.folderName || selectedMeta.folderName || selectedMeta.subject}</p>
            </div>
            {removingId === selectedMeta.id ? (
              <>
                <Button variant="danger" size="sm" onClick={() => void handleRemove(selectedMeta.id)}>Confirm remove</Button>
                <Button variant="ghost" size="sm" onClick={() => setRemovingId(null)}>Cancel</Button>
              </>
            ) : (
              <Button variant="outline" size="sm" leftIcon="trash" onClick={() => setRemovingId(selectedMeta.id)}>
                Remove
              </Button>
            )}
          </div>

          <Tabs tabs={tabs} value={activeTab} onChange={value => setActiveTab(value as ReaderTab)} ariaLabel="Offline review sections" />

          <div className="offline-reader-panel">
            {activeTab === 'material' && reviewer && (
              <MaterialView reviewer={reviewer} objectUrl={objectUrl} />
            )}
            {activeTab === 'flashcards' && reviewer && (
              <FlashcardDrill cards={reviewer.flashcards} />
            )}
            {activeTab === 'practice' && reviewer && (
              <div className="offline-practice-list">
                {reviewer.practiceItems.length ? (
                  reviewer.practiceItems.map(item => <PracticeQuestion key={item.id} item={item} />)
                ) : (
                  <EmptyState icon="target" title="No practice questions" description="This reviewer has no generated practice questions saved for offline." />
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
