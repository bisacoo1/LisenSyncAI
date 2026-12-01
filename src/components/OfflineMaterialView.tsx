import { useState } from 'react'
import { Icon, Button, EmptyState } from '@/components/ui'
import type { OfflineReviewer } from '@/lib/offline'

function formatBytes(bytes: number | null): string {
  if (!bytes) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export default function OfflineMaterialView({ reviewer, objectUrl }: { reviewer: OfflineReviewer; objectUrl: string | null }) {
  const [showText, setShowText] = useState(!reviewer.fileBlob && Boolean(reviewer.extractedText))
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
        {(hasRenderableFile && reviewer.extractedText) && (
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

      {reviewer.fileBlob && objectUrl && <p><a href={objectUrl} download={reviewer.sourceFilename || reviewer.title}>Save original file to device</a></p>}
      {(showText || !hasRenderableFile) && reviewer.extractedText ? (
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
          title="No readable material in this download"
          description="Open the saved original file if available, or update this download from My Reviewers while connected. Your saved study sets remain available."
          action={reviewer.extractedText ? { label: 'Read text', variant: 'primary', onClick: () => setShowText(true) } : undefined}
        />
      )}
    </div>
  )
}

