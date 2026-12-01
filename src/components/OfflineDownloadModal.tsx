import { useState } from 'react'
import type { ReviewMaterial } from '@/types'
import { Badge, Button, EmptyState, Input, Modal } from '@/components/ui'
import './OfflineDownloadModal.css'

interface OfflineDownloadEntry {
  material: ReviewMaterial
  folderName: string
}

interface OfflineDownloadModalProps {
  entries: OfflineDownloadEntry[]
  savedIds: Set<string>
  downloadingId: string | null
  error?: string | null
  onDownload: (entry: OfflineDownloadEntry) => void
  onClose: () => void
  onOpenOffline: () => void
  onUpload: () => void
}

export default function OfflineDownloadModal({
  entries, savedIds, downloadingId, error, onDownload, onClose, onOpenOffline, onUpload,
}: OfflineDownloadModalProps) {
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()
  const matches = entries.filter(({ material, folderName }) =>
    [material.title, material.source_filename, folderName, material.subject]
      .some(value => value?.toLowerCase().includes(query)),
  )
  const activeEntry = entries.find(entry => entry.material.id === downloadingId)

  return (
    <Modal
      open
      onClose={onClose}
      title="Download for offline"
      description="Save a reviewer’s original file (when available), extracted text, flashcards, and practice questions in this browser on this device. Connect to the internet to download, then open Offline review to study. This does not export a file to your Downloads folder."
      size="lg"
      footer={(
        <div className="offline-download-footer">
          <Button variant="secondary" onClick={onClose}>Close</Button>
          <Button variant="primary" leftIcon="book-open" disabled={Boolean(downloadingId)} onClick={onOpenOffline}>Open offline review</Button>
        </div>
      )}
    >
      {error && <p className="offline-download-error" role="alert">Could not save for offline: {error} Please try downloading again.</p>}
      {entries.length ? <>
        <Input label="Find a reviewer" placeholder="Search by title, file, or subject" leftIcon="search" fullWidth value={search} onChange={event => setSearch(event.target.value)} />
        <p className="offline-download-status" role="status" aria-live="polite">
          {downloadingId
            ? `Downloading ${activeEntry?.material.title || 'reviewer'}… Keep this page open until it finishes.`
            : `${entries.filter(entry => savedIds.has(entry.material.id)).length} of ${entries.length} reviewers saved on this device.`}
        </p>
        {matches.length ? <ul className="offline-download-list" aria-label="Reviewers available to download">
          {matches.map(entry => {
            const { material, folderName } = entry
            const saved = savedIds.has(material.id)
            const downloading = downloadingId === material.id
            return (
              <li key={material.id} className="offline-download-row">
                <div className="offline-download-copy">
                  <strong>{material.title}</strong>
                  <span className="offline-download-meta">{folderName} · {material.source_filename || 'Text reviewer'}</span>
                  {saved && <Badge variant="success" size="sm">Available offline</Badge>}
                </div>
                <Button
                  variant={saved ? 'secondary' : 'outline'}
                  leftIcon={saved ? 'refresh-cw' : 'download'}
                  loading={downloading}
                  disabled={Boolean(downloadingId)}
                  aria-label={`${saved ? 'Update offline copy of' : 'Download'} ${material.title}${saved ? '' : ' for offline review'}`}
                  onClick={() => onDownload(entry)}
                >
                  {downloading ? 'Downloading…' : saved ? 'Update copy' : 'Download'}
                </Button>
              </li>
            )
          })}
        </ul> : <EmptyState icon="search" title="No matching reviewers" description="Try another title, filename, or subject." />}
        <p className="offline-download-note">Saved copies use browser storage. Clearing site data removes them. Use Update copy after changing a reviewer to keep its offline content current.</p>
      </> : <EmptyState
        icon="download"
        title="No reviewers to download yet"
        description="Upload materials first, then return here to save them for offline review."
        action={{ label: 'Upload materials', variant: 'primary', onClick: onUpload }}
      />}
    </Modal>
  )
}
