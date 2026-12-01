// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import OfflineReviewPage from '../src/pages/OfflineReviewPage'
import { offlineReviewer } from './fixtures/offlineReviewer'

const cache = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn(), remove: vi.fn() }))
vi.mock('../src/lib/offline', () => ({ listOfflineReviewers: cache.list, getOfflineReviewer: cache.get, removeOfflineReviewer: cache.remove }))

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('No offline network requests allowed')))
  cache.list.mockReset().mockResolvedValue([offlineReviewer()])
  cache.get.mockReset().mockResolvedValue(offlineReviewer())
  cache.remove.mockReset().mockResolvedValue(undefined)
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
function page() { return render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><OfflineReviewPage /></MemoryRouter>) }

async function openDeck() {
  fireEvent.click(await screen.findByRole('button', { name: 'Open downloaded deck Downloaded pharmacology' }))
  await screen.findByText('How do you want to study?')
}

describe('downloaded-only study library', () => {
  it('loads from local cache and opens only modes present in the saved deck', async () => {
    cache.get.mockResolvedValue(offlineReviewer({ practiceItems: [] }))
    page()
    await openDeck()
    expect(screen.getByRole('button', { name: 'Study Mode. 2 cards ready' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Exam Mode/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Study Mode. 2 cards ready' }))
    expect(screen.getByText('First card prompt')).toBeTruthy()
    expect(cache.get).toHaveBeenCalledWith('downloaded-1')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('searches downloaded decks, shows an empty result, and restores the list', async () => {
    page()
    await screen.findByRole('button', { name: /Open downloaded deck/ })
    fireEvent.change(screen.getByLabelText('Search downloaded decks'), { target: { value: 'online-only deck' } })
    expect(screen.getByText('No matching downloaded decks')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Open downloaded deck/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(screen.getByRole('button', { name: /Open downloaded deck/ })).toBeTruthy()
    expect(cache.list).toHaveBeenCalledTimes(1)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('offers a download explanation when the device has no saved decks', async () => {
    cache.list.mockResolvedValue([])
    page()
    expect(await screen.findByText('No downloaded decks yet')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Browse My Reviewers' })).toBeTruthy()
    expect(cache.get).not.toHaveBeenCalled()
  })

  it('removes only the local copy after confirmation', async () => {
    page()
    fireEvent.click(await screen.findByRole('button', { name: 'Remove downloaded copy of Downloaded pharmacology' }))
    expect(cache.remove).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm remove' }))
    await screen.findByText('No downloaded decks yet')
    expect(cache.remove).toHaveBeenCalledWith('downloaded-1')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('reports storage errors separately from an empty library and retries', async () => {
    cache.list.mockRejectedValueOnce(new Error('Storage blocked'))
    page()
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.queryByText('No downloaded decks yet')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('button', { name: /Open downloaded deck/ })).toBeTruthy()
  })

  it('reports missing cached decks instead of showing another deck or a blank panel', async () => {
    cache.get.mockResolvedValue(null)
    page()
    fireEvent.click(await screen.findByRole('button', { name: /Open downloaded deck/ }))
    expect(await screen.findByText('Couldn’t open downloaded deck')).toBeTruthy()
    expect(screen.queryByText('First card prompt')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'All downloaded decks' }))
    expect(screen.getByRole('button', { name: /Open downloaded deck/ })).toBeTruthy()
  })

  it('supports text-only downloads without claiming study modes were saved', async () => {
    cache.get.mockResolvedValue(offlineReviewer({ flashcards: [], practiceItems: [] }))
    page()
    await openDeck()
    expect(screen.getByText('No study sets in this download')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Read downloaded material' }))
    expect(screen.getByText('Locally saved lecture text.')).toBeTruthy()
  })

  it('ignores a stale load when returning to the downloaded library', async () => {
    let resolve!: (value: ReturnType<typeof offlineReviewer>) => void
    cache.get.mockImplementation(() => new Promise(done => { resolve = done }))
    page()
    fireEvent.click(await screen.findByRole('button', { name: /Open downloaded deck/ }))
    await screen.findByText('Opening downloaded deck…')
    fireEvent.click(screen.getByRole('button', { name: 'All downloaded decks' }))
    resolve(offlineReviewer())
    await waitFor(() => expect(screen.queryByText('How do you want to study?')).toBeNull())
  })
})
