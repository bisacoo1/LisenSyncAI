// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import OfflineStudySession from '../src/components/OfflineStudySession'
import { offlineReviewer, practiceItem } from './fixtures/offlineReviewer'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
beforeEach(() => { vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network forbidden in offline study'))) })

function session(mode: Parameters<typeof OfflineStudySession>[0]['mode']) {
  return render(<OfflineStudySession reviewer={offlineReviewer()} mode={mode} onExit={vi.fn()} />)
}

describe('offline study sessions', () => {
  it('reveals and rates one flashcard at a time, with skip, completion, and restart', () => {
    session('flashcards')
    expect(screen.getByText('First card prompt')).toBeTruthy()
    expect(screen.queryByText('First saved answer')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Show Answer' }))
    expect(screen.getByText('First saved answer')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Recalled', exact: true }))
    expect(screen.getByText('Second card prompt')).toBeTruthy()
    expect(screen.queryByText('First saved answer')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Skip card' }))
    expect(screen.getByText('Session complete')).toBeTruthy()
    expect(screen.getByText('1 of 2 cards recalled confidently.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Study again' }))
    expect(screen.getByText('First card prompt')).toBeTruthy()
    expect(screen.queryByText('First saved answer')).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('checks MCQs, shows saved rationale only after answering, and retries missed items', () => {
    session('mcq')
    expect(screen.queryByText(/Saved explanation/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Check answer' }).hasAttribute('disabled')).toBe(true)
    fireEvent.click(screen.getByRole('radio', { name: /Zero-order/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Check answer' }))
    expect(screen.getByText('Incorrect.')).toBeTruthy()
    expect(screen.getByText(/Saved explanation/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Next question' }))
    expect(screen.getByText(/0 of 1 correct/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Review missed questions' }))
    expect(screen.queryByText('Incorrect.')).toBeNull()
    expect(screen.queryByText(/Saved explanation/)).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: /First-order/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Check answer' }))
    expect(screen.getByText('Correct.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Next question' }))
    expect(screen.getByText(/1 of 1 correct/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Review missed questions' })).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
  })

  it.each(['diagnosis', 'identification', 'flashcard_drill', 'enumeration', 'calculation'] as const)('allows offline input and feedback for %s', mode => {
    session(mode)
    const input = screen.getByLabelText(mode === 'enumeration' ? 'Your answers (one per line)' : 'Your answer')
    fireEvent.change(input, { target: { value: mode === 'enumeration' ? 'beta\nalpha' : mode === 'calculation' ? '1.01' : 'aspirin' } })
    fireEvent.click(screen.getByRole('button', { name: 'Check answer' }))
    expect(screen.getByText('Correct.')).toBeTruthy()
    if (mode === 'calculation') expect(screen.getByText('1.01 mL', { exact: false })).toBeTruthy()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('reorders sequence steps with accessible controls', () => {
    session('sequence')
    fireEvent.click(screen.getByRole('button', { name: 'Move step 2 up' }))
    fireEvent.click(screen.getByRole('button', { name: 'Check answer' }))
    expect(screen.getByText('Correct.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Move step 2 up' }).hasAttribute('disabled')).toBe(true)
  })

  it('uses downloaded source passages without an online document lookup', () => {
    const item = practiceItem('mcq', { source_citations: [{ sectionId: 's1', label: 'PDF page 2', quote: 'The supporting passage saved in this downloaded deck.' }] })
    render(<OfflineStudySession reviewer={offlineReviewer({ practiceItems: [item] })} mode="mcq" onExit={vi.fn()} />)
    expect(screen.queryByText('PDF page 2')).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: /First-order/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Check answer' }))
    expect(screen.getByText('PDF page 2')).toBeTruthy()
    expect(screen.getByText('The supporting passage saved in this downloaded deck.')).toBeTruthy()
    expect(fetch).not.toHaveBeenCalled()
  })
})
