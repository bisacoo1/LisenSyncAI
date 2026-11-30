import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import { Select, useToast } from '@/components/ui'
import type { StudyTrack } from '@/types'

export function StudyModeSwitcher({
  className = 'sidebar-mode-switcher',
  onModeChanged,
}: {
  className?: string
  onModeChanged?: () => void
}) {
  const { profile, setStudyTrack } = useAuth()
  const { addToast } = useToast()
  const navigate = useNavigate()
  const [saving, setSaving] = useState(false)

  if (!profile) return null

  const onChange = async (event: React.ChangeEvent<HTMLSelectElement>) => {
    const track: StudyTrack = event.target.value === 'board' ? 'board' : 'course'
    if (track === (profile.track ?? 'board')) return

    setSaving(true)
    try {
      await setStudyTrack(track)
      onModeChanged?.()
      navigate(track === 'course' ? '/dashboard' : '/board-exam', { replace: true })
      addToast({
        type: 'success',
        title: track === 'course' ? 'Study mode active' : 'Board Exam mode active',
        message: 'Your account and study progress stay the same.',
      })
    } catch (error) {
      addToast({
        type: 'error',
        title: 'Could not change mode',
        message: error instanceof Error ? error.message : 'Please try again.',
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className={className}>
      <Select
        label="Current mode"
        value={profile.track ?? 'board'}
        onChange={onChange}
        disabled={saving}
        fullWidth
        options={[
          { value: 'course', label: 'Study mode' },
          { value: 'board', label: 'Board Exam mode' },
        ]}
      />
      <span className="sidebar-mode-status" role="status" aria-live="polite">
        {saving ? 'Switching mode…' : ''}
      </span>
    </div>
  )
}
