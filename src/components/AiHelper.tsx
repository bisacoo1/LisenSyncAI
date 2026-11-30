import { useEffect, useState } from 'react'
import { explainText, type AiReference } from '@/lib/ai'
import { useAuth } from '@/context/AuthContext'
import type { BoardProgramKey } from '@/types'
import { Button, Icon, Spinner, useToast } from '@/components/ui'
import StudyMarkdown from '@/components/StudyMarkdown'
import { supabase } from '@/lib/supabase'

interface AiHelperProps {
  /** Text describing the question, options, correct answer, and rationale */
  contextText: string
  materialId: string | null
  program: BoardProgramKey
  subject: string
  /** Changes per question so state resets automatically */
  itemKey: string
}

interface SourceDocument {
  title: string
  text: string
}

function AiSourceNotes({
  references,
  searchSuggestions,
  documentTitle,
}: {
  references: AiReference[]
  searchSuggestions?: string
  documentTitle?: string
}) {
  return (
    <div className="ai-helper-attribution">
      <strong>References</strong>
      {references.length ? (
        <ol>
          {references.map(reference => (
            <li key={reference.url}>
              <a href={reference.url} target="_blank" rel="noopener noreferrer">{reference.title}</a>
            </li>
          ))}
        </ol>
      ) : (
        <p className="ai-helper-no-references">No web references were returned.</p>
      )}
      {searchSuggestions && (
        <iframe
          className="ai-helper-search-suggestions"
          title="Google Search suggestions"
          srcDoc={searchSuggestions}
          sandbox="allow-scripts allow-forms allow-popups"
        />
      )}
      {documentTitle && <p className="ai-helper-study-source">Uploaded study material: {documentTitle}</p>}
    </div>
  )
}

export default function AiHelper({ contextText, materialId, program, subject, itemKey }: AiHelperProps) {
  const { profile } = useAuth()
  const { addToast } = useToast()
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [explanation, setExplanation] = useState<string | null>(null)
  const [question, setQuestion] = useState('')
  const [sourceDocument, setSourceDocument] = useState<SourceDocument | null>(null)
  const [references, setReferences] = useState<AiReference[]>([])
  const [searchSuggestions, setSearchSuggestions] = useState<string>()
  const [thread, setThread] = useState<{
    q: string
    a: string
    references: AiReference[]
    searchSuggestions?: string
  }[]>([])

  useEffect(() => {
    setOpen(false)
    setExplanation(null)
    setQuestion('')
    setSourceDocument(null)
    setReferences([])
    setSearchSuggestions(undefined)
    setThread([])
    setLoading(false)
  }, [itemKey])

  async function loadSourceDocument(): Promise<SourceDocument | null> {
    if (!materialId) return null
    if (!profile?.id) throw new Error('Sign in to load the uploaded study document.')

    const { data, error } = await supabase
      .from('review_materials')
      .select('title,extracted_text')
      .eq('user_id', profile.id)
      .eq('study_track', profile.track || 'board')
      .eq('id', materialId)
      .maybeSingle()
    if (error) throw error
    if (!data) throw new Error('The uploaded study document could not be found.')
    return { title: data.title, text: data.extracted_text || '' }
  }

  async function explain() {
    if (loading || !contextText) return
    setLoading(true)
    try {
      const source = await loadSourceDocument()
      setSourceDocument(source)
      const r = await explainText({
        selectedText: contextText,
        documentText: source?.text,
        documentTitle: source?.title,
        program,
        subject,
        track: profile?.track || 'board',
        concise: true,
        googleSearch: true,
      })
      setExplanation(r.explanation)
      setReferences(r.references)
      setSearchSuggestions(r.searchSuggestions)
      setOpen(true)
    } catch (e: any) {
      addToast({ type: 'error', title: 'AI explanation failed', message: e.message })
    } finally {
      setLoading(false)
    }
  }

  async function ask() {
    const q = question.trim()
    if (!q || loading) return
    setLoading(true)
    try {
      const r = await explainText({
        selectedText: contextText,
        documentText: sourceDocument?.text,
        documentTitle: sourceDocument?.title,
        followUp: q,
        program,
        subject,
        track: profile?.track || 'board',
        concise: true,
        googleSearch: true,
      })
      setThread(t => [...t, {
        q,
        a: r.explanation,
        references: r.references,
        searchSuggestions: r.searchSuggestions,
      }])
      setQuestion('')
    } catch (e: any) {
      addToast({ type: 'error', title: 'AI request failed', message: e.message })
    } finally {
      setLoading(false)
    }
  }

  if (!open) {
    return (
      <div style={{ marginTop: 12 }}>
        <Button variant="outline" size="sm" leftIcon="brain" onClick={explain} loading={loading}>
          {loading ? 'Thinking…' : 'Ask AI to explain'}
        </Button>
      </div>
    )
  }

  return (
    <div style={{ marginTop: 16, padding: 16, background: 'var(--panel-2)', border: '1px solid var(--primary-border)', borderRadius: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <Icon name="brain" size={16} style={{ color: 'var(--primary)' }} />
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--primary)' }}>AI Explanation</span>
      </div>

      {loading && !explanation && !thread.length ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--muted)', fontSize: 13 }}>
          <Spinner size="sm" /> Thinking…
        </div>
      ) : (
        <div className="ai-helper-content">
          <StudyMarkdown>{explanation || ''}</StudyMarkdown>
        </div>
      )}
      {!loading && explanation && (
        <AiSourceNotes
          references={references}
          searchSuggestions={searchSuggestions}
          documentTitle={sourceDocument?.title}
        />
      )}

      {thread.map((t, i) => (
        <div key={i} style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--primary)', marginBottom: 4 }}>You: {t.q}</div>
          <div className="ai-helper-content"><StudyMarkdown>{t.a}</StudyMarkdown></div>
          <AiSourceNotes
            references={t.references}
            searchSuggestions={t.searchSuggestions}
            documentTitle={sourceDocument?.title}
          />
        </div>
      ))}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
        <input
          value={question}
          onChange={e => setQuestion(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && !e.shiftKey && ask()}
          placeholder="Ask a follow-up question…"
          aria-label="Ask a follow-up question"
          disabled={loading}
          style={{ flex: '1 1 160px', minWidth: 0, padding: '10px 12px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--panel)', color: 'var(--text)', fontSize: 13 }}
        />
        <Button variant="primary" size="sm" onClick={ask} loading={loading} disabled={!question.trim()}>
          Ask
        </Button>
      </div>
    </div>
  )
}
