import { renderToStaticMarkup } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom/server'
import { describe, expect, it, vi } from 'vitest'
import OfflineDownloadModal from '../src/components/OfflineDownloadModal'
import MyReviewersPage from '../src/pages/MyReviewersPage'
import { ToastProvider } from '../src/components/ui'
import type { ReviewMaterial } from '../src/types'

vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({ profile: { id: 'learner', track: 'course', board_program: 'pharmacy' } }),
}))

const material: ReviewMaterial = {
  id: 'reviewer-1', user_id: 'learner', title: 'Drug metabolism', subject: 'Pharmacology',
  board_program: 'pharmacy', source_filename: 'lecture.pdf', file_uri: 'learner/lecture.pdf',
  mime_type: 'application/pdf', file_size: 1000, extracted_text: 'Lecture content',
  created_at: '2026-12-01T00:00:00Z',
}
const entries = [
  { material, folderName: 'Semester one' },
  { material: { ...material, id: 'reviewer-2', title: 'Dose calculations', source_filename: null, file_uri: null }, folderName: 'Pharmaceutics' },
]

function renderPicker(overrides: Partial<React.ComponentProps<typeof OfflineDownloadModal>> = {}) {
  return renderToStaticMarkup(<OfflineDownloadModal
    entries={entries}
    savedIds={new Set()}
    downloadingId={null}
    onDownload={vi.fn()}
    onClose={vi.fn()}
    onOpenOffline={vi.fn()}
    onUpload={vi.fn()}
    {...overrides}
  />)
}

describe('reviewer offline download picker', () => {
  it('puts the offline download action beside add subject and upload in the library header', () => {
    const html = renderToStaticMarkup(<StaticRouter location="/my-reviewers"><ToastProvider><MyReviewersPage /></ToastProvider></StaticRouter>)
    expect(html).toContain('Add subject')
    expect(html).toContain('Upload materials')
    expect(html).toContain('Download for offline')
    expect(html.indexOf('Download for offline')).toBeGreaterThan(html.indexOf('Upload materials'))
  })

  it('lists foldered and text-only reviewers with clear download actions', () => {
    const html = renderPicker()
    for (const text of ['Drug metabolism', 'Semester one', 'lecture.pdf', 'Dose calculations', 'Text reviewer']) {
      expect(html).toContain(text)
    }
    expect(html).toContain('aria-label="Download Drug metabolism for offline review"')
    expect(html).toContain('0 of 2 reviewers saved on this device.')
    expect(html).toContain('Find a reviewer')
  })

  it('explains device storage rather than promising a Downloads-folder export', () => {
    const html = renderPicker()
    expect(html).toContain('in this browser on this device')
    expect(html).toContain('This does not export a file to your Downloads folder.')
    expect(html).toContain('Clearing site data removes them.')
    expect(html).toContain('Open offline review')
  })

  it('marks saved reviewers and allows updating the offline copy', () => {
    const html = renderPicker({ savedIds: new Set(['reviewer-1']) })
    expect(html).toContain('Available offline')
    expect(html).toContain('Update copy')
    expect(html).toContain('aria-label="Update offline copy of Drug metabolism"')
    expect(html).toContain('1 of 2 reviewers saved on this device.')
  })

  it('announces download progress and disables other downloads while saving', () => {
    const html = renderPicker({ downloadingId: 'reviewer-1' })
    expect(html).toContain('Downloading Drug metabolism…')
    expect(html).toContain('aria-busy="true"')
    expect(html).toMatch(/disabled=""[^>]*aria-label="Download Dose calculations for offline review"/)
    expect(html).toContain('role="status"')
  })

  it('keeps failed downloads visible with a retryable error', () => {
    const html = renderPicker({ error: 'Not enough browser storage.' })
    expect(html).toContain('role="alert"')
    expect(html).toContain('Not enough browser storage.')
    expect(html).toContain('Please try downloading again.')
    expect(html).toContain('0 of 2 reviewers saved on this device.')
    expect(html).not.toMatch(/disabled=""[^>]*aria-label="Download Drug metabolism/)
  })

  it('offers upload and access to offline review for an empty library', () => {
    const html = renderPicker({ entries: [] })
    expect(html).toContain('No reviewers to download yet')
    expect(html).toContain('Upload materials')
    expect(html).toContain('Open offline review')
    expect(html).not.toContain('Find a reviewer')
  })
})
