import { useId, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import type { PracticeItem } from '@/types'
import './QuestionSourcePanel.css'

/** Mount only after an answer is revealed; passages may contain the answer. */
export default function QuestionSourcePanel({ item }: { item: Pick<PracticeItem, 'material_id' | 'source_citations'> }) {
  const bodyId = useId()
  const [open, setOpen] = useState(false)
  const [material, setMaterial] = useState<{ title: string; source_filename: string | null } | null>(null)
  const [status, setStatus] = useState<'idle' | 'loading' | 'loaded' | 'error'>('idle')
  const citations = item.source_citations || []

  async function toggle() {
    setOpen(previous => !previous)
    if (open || !item.material_id || !citations.length || (status !== 'idle' && status !== 'error')) return
    setStatus('loading')
    try {
      const { data, error } = await supabase.from('review_materials')
        .select('title, source_filename').eq('id', item.material_id).maybeSingle()
      if (error || !data) throw new Error('Material unavailable')
      setMaterial(data)
      setStatus('loaded')
    } catch {
      setStatus('error')
    }
  }

  return (
    <section className="question-source" aria-label="Question source">
      <button type="button" className="question-source-toggle" aria-expanded={open} aria-controls={open ? bodyId : undefined} onClick={toggle}>
        <span>{open ? 'Hide source' : 'View source'}</span>
        <span aria-hidden="true">{open ? '−' : '+'}</span>
      </button>
      {open && (
        <div id={bodyId} className="question-source-body">
          {citations.length ? <>
            <h3>Source from your material</h3>
            {status === 'loading' && <p role="status">Loading document details…</p>}
            {material && <p className="question-source-document">{material.title}{material.source_filename && material.source_filename !== material.title ? ` · ${material.source_filename}` : ''}</p>}
            {status === 'error' && <p role="status">Document details could not be loaded. Close and reopen to retry.</p>}
            {citations.map((citation, index) => (
              <figure key={`${citation.sectionId}-${index}`}>
                <figcaption>{citation.label}</figcaption>
                <blockquote>{citation.quote}</blockquote>
              </figure>
            ))}
            {material && item.material_id && <Link to={`/side-by-side/${encodeURIComponent(item.material_id)}`} target="_blank" rel="noopener noreferrer">Open material (new tab) →</Link>}
            <p className="question-source-note">These passages were matched to the extracted text of your material. This does not independently verify the AI-generated answer. Extraction can contain errors; compare with the original document and current authoritative references.</p>
          </> : <p>{item.source_citations == null
            ? 'No source passage saved for this question. Older, manually created, and shared questions may not include source evidence.'
            : 'Supporting passage unavailable. No matching quote was saved from the material; do not treat this answer as verified.'}</p>}
        </div>
      )}
    </section>
  )
}
