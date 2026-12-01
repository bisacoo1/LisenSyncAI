import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Icon, Button, Badge, EmptyState, Input } from '@/components/ui'
import { WorkspacePageHeader } from '@/components/WorkspacePageHeader'
import { listOfflineReviewers, getOfflineReviewer, removeOfflineReviewer, type OfflineReviewer, type OfflineReviewerMeta } from '@/lib/offline'
import { getOfflineStudyContent, OFFLINE_STUDY_MODES, type OfflineStudyMode } from '@/lib/offlineStudy'
import OfflineStudySession from '@/components/OfflineStudySession'
import OfflineMaterialView from '@/components/OfflineMaterialView'

export default function OfflineReviewPage() {
  const navigate = useNavigate()
  const [metas, setMetas] = useState<OfflineReviewerMeta[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [reviewer, setReviewer] = useState<OfflineReviewer | null>(null)
  const [mode, setMode] = useState<OfflineStudyMode | 'material' | null>(null)
  const [objectUrl, setObjectUrl] = useState<string | null>(null)
  const [removingId, setRemovingId] = useState<string | null>(null)
  const [removing, setRemoving] = useState(false)
  const [search, setSearch] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [deckError, setDeckError] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(null)
    listOfflineReviewers().then(result => { if (active) setMetas(result) })
      .catch(() => { if (active) setError('Could not load downloaded decks. Check your browser storage permissions and try again.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [retry])

  useEffect(() => {
    let active = true
    setReviewer(null)
    setDeckError(null)
    setMode(null)
    if (selectedId) {
      getOfflineReviewer(selectedId).then(result => {
        if (!active) return
        if (!result) setDeckError('This deck is no longer downloaded. Return to your downloaded decks or download it again from My Reviewers.')
        else setReviewer(result)
      }).catch(() => {
        if (active) setDeckError('Could not open this downloaded deck. Check your browser storage and try again.')
      })
    }
    return () => { active = false }
  }, [selectedId, retry])

  useEffect(() => {
    if (!reviewer?.fileBlob) { setObjectUrl(null); return }
    const url = URL.createObjectURL(reviewer.fileBlob)
    setObjectUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [reviewer])

  const content = useMemo(() => reviewer ? getOfflineStudyContent(reviewer) : null, [reviewer])
  const availableModes = OFFLINE_STUDY_MODES.map(option => ({
    ...option,
    count: option.type === 'flashcards' ? content?.cards.length || 0 : content?.items.filter(item => item.type === option.type).length || 0,
  })).filter(option => option.count > 0)
  const query = search.trim().toLowerCase()
  const matches = metas.filter(meta => [meta.title, meta.subject, meta.folderName, meta.sourceFilename].some(value => value?.toLowerCase().includes(query)))
  const selectedMeta = metas.find(meta => meta.id === selectedId)

  function openDeck(id: string) {
    setReviewer(null)
    setDeckError(null)
    setMode(null)
    setSelectedId(id)
  }
  function backToLibrary() {
    setSelectedId(null)
    setMode(null)
    setReviewer(null)
    setRemovingId(null)
  }
  async function handleRemove(id: string) {
    if (removing) return
    setRemoving(true)
    setError(null)
    try {
      await removeOfflineReviewer(id)
      setMetas(previous => previous.filter(meta => meta.id !== id))
      setRemovingId(null)
      if (selectedId === id) backToLibrary()
    } catch {
      setError('Could not remove this downloaded deck. Please try again.')
    } finally { setRemoving(false) }
  }

  return (
    <div className="container workspace-page offline-page">
      <WorkspacePageHeader
        eyebrow="OFFLINE STUDY"
        index={selectedId ? 'DOWNLOADED DECK' : 'STUDY LIBRARY'}
        title={selectedId ? reviewer?.title || selectedMeta?.title || 'Downloaded deck' : <>Your downloaded <em>study decks.</em></>}
        description={selectedId
          ? `${reviewer?.folderName || selectedMeta?.folderName || selectedMeta?.subject || 'Offline review'} · Choose a study mode from your saved content.`
          : 'The familiar study experience, using only decks downloaded to this browser and device.'}
        action={<Button variant="outline" leftIcon="download" onClick={() => navigate('/reviewers')}>Manage downloads</Button>}
      />
      <div className="offline-banner" role="note">
        <Icon name="download" size={18} />
        <span>Downloaded content only. Answers and recall ratings stay in this session; XP, streaks, spaced-repetition schedules, and account progress are not updated. AI tools are unavailable offline.</span>
      </div>
      {error && <div role="alert"><p>{error}</p><Button variant="outline" onClick={() => setRetry(value => value + 1)}>Try again</Button></div>}
      {selectedId ? (
        <>
          <div className="offline-reader-backrow"><Button variant="ghost" leftIcon="arrow-left" onClick={backToLibrary}>All downloaded decks</Button></div>
          {deckError ? <EmptyState icon="alert-circle" title="Couldn’t open downloaded deck" description={deckError}
            action={{ label: 'Try again', variant: 'primary', onClick: () => setRetry(value => value + 1) }} />
          : !reviewer ? <p role="status">Opening downloaded deck…</p>
          : mode === 'material' ? <>
            <Button variant="ghost" leftIcon="arrow-left" onClick={() => setMode(null)}>Choose another mode</Button>
            <OfflineMaterialView reviewer={reviewer} objectUrl={objectUrl} />
          </> : mode ? <OfflineStudySession key={`${reviewer.id}-${mode}`} reviewer={reviewer} mode={mode} onExit={() => setMode(null)} />
          : <section className="reviewer-mode-section" aria-labelledby="offline-mode-title">
            <div className="reviewer-mode-heading"><span className="reviewer-mode-heading-icon"><Icon name="book-open" size={18} /></span><div>
              <h2 id="offline-mode-title">How do you want to study?</h2>
              <p>{availableModes.length} study modes ready from this download.</p>
            </div></div>
            {Boolean(content?.unavailable) && <p role="status">Some saved study items could not be opened. Download an updated copy from My Reviewers when connected.</p>}
            <div className="reviewer-mode-grid">
              {availableModes.map(option => <button key={option.type} type="button" className="reviewer-mode-card" onClick={() => setMode(option.type)} aria-label={`${option.title}. ${option.count} ${option.type === 'flashcards' ? 'cards' : 'questions'} ready`}>
                <span className="reviewer-mode-icon"><Icon name={option.icon} size={18} /></span>
                <span className="reviewer-mode-title">{option.title}</span>
                <span className="reviewer-mode-description">{option.description}</span>
                <span className="reviewer-mode-count">{option.count} {option.type === 'flashcards' ? 'cards' : 'questions'} ready</span>
              </button>)}
            </div>
            {!availableModes.length && <EmptyState icon="book-open" title="No study sets in this download" description="You can still read the saved material. Generate study sets online and update the download to practice them here." />}
            {(reviewer.fileBlob || reviewer.extractedText) && <div className="offline-reader-backrow"><Button variant="outline" leftIcon="file-text" onClick={() => setMode('material')}>Read downloaded material</Button></div>}
          </section>}
        </>
      ) : loading ? <p role="status">Loading downloaded decks…</p>
      : !metas.length ? !error && <EmptyState icon="download" title="No downloaded decks yet" description="Download decks from My Reviewers while connected. Only downloaded decks will appear here."
        action={{ label: 'Browse My Reviewers', variant: 'primary', onClick: () => navigate('/reviewers') }} />
      : <>
        <Input label="Search downloaded decks" type="search" leftIcon="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search by title, file, or subject" fullWidth />
        <p role="status" aria-live="polite">{matches.length} downloaded {matches.length === 1 ? 'deck' : 'decks'}</p>
        {matches.length ? <div className="reviewer-set-list">
          {matches.map(meta => <article className="reviewer-set-card" key={meta.id}>
            <button type="button" className="reviewer-set-main" onClick={() => openDeck(meta.id)} aria-label={`Open downloaded deck ${meta.title}`}>
              <span className="reviewer-set-icon"><Icon name="book-open" size={18} /></span>
              <span className="reviewer-set-copy"><strong>{meta.title}</strong><span>{meta.folderName || meta.subject} · {meta.flashcardCount} cards · {meta.practiceCount} questions</span><span>Downloaded {new Date(meta.downloadedAt).toLocaleDateString()}</span></span>
              <Badge variant="success" size="sm">Downloaded</Badge><Icon name="chevron-right" size={18} />
            </button>
            <div className="reviewer-set-actions">
              {removingId === meta.id ? <>
                <Button variant="danger" size="sm" loading={removing} onClick={() => void handleRemove(meta.id)}>Confirm remove</Button>
                <Button variant="ghost" size="sm" disabled={removing} onClick={() => setRemovingId(null)}>Cancel</Button>
              </> : <Button variant="outline" size="icon" leftIcon="trash" aria-label={`Remove downloaded copy of ${meta.title}`} disabled={removing} onClick={() => setRemovingId(meta.id)} />}
            </div>
          </article>)}
        </div> : <EmptyState icon="search" title="No matching downloaded decks" description="Try another title or subject. Online-only decks are not included." action={{ label: 'Clear search', variant: 'secondary', onClick: () => setSearch('') }} />}
      </>}
    </div>
  )
}
