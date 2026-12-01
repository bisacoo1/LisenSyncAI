import { renderToStaticMarkup } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { searchStudyDecks } from '../src/lib/studyDeckSearch'
import MyReviewersPage from '../src/pages/MyReviewersPage'
import { ToastProvider } from '../src/components/ui'

vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({ profile: { id: 'learner', track: 'course', board_program: 'pharmacy' } }),
}))

const decks = [
  { material: { title: 'Drug metabolism', source_filename: 'Week_03.pdf', subject: 'Pharmacology', subject_folder_id: null }, folderName: 'Pharmacology', modeCounts: { mcq: 5 } },
  { material: { title: 'Dose calculations', source_filename: null, subject: 'Pharmaceutics', subject_folder_id: 'folder-2' }, folderName: 'Semester two', modeCounts: { mcq: 10 } },
  { material: { title: 'Drug absorption', source_filename: 'Lecture.docx', subject: 'Pharmacology', subject_folder_id: 'folder-3' }, folderName: 'Clinical sciences', modeCounts: { mcq: 3 } },
]

function renderLibrary(location: string) {
  return renderToStaticMarkup(<StaticRouter location={location}><ToastProvider><MyReviewersPage /></ToastProvider></StaticRouter>)
}

describe('study deck search', () => {
  it('finds titles case-insensitively, including decks inside subject folders', () => {
    expect(searchStudyDecks(decks, '  DOSE  ')).toEqual([decks[1]])
    expect(searchStudyDecks(decks, 'drug')).toEqual([decks[0], decks[2]])
  })

  it('matches filenames, academic subjects, and folder names', () => {
    expect(searchStudyDecks(decks, 'week_03.pdf')).toEqual([decks[0]])
    expect(searchStudyDecks(decks, 'pharmacology')).toEqual([decks[0], decks[2]])
    expect(searchStudyDecks(decks, 'semester two')).toEqual([decks[1]])
  })

  it('requires all words while allowing them to match different fields', () => {
    expect(searchStudyDecks(decks, 'dose semester')).toEqual([decks[1]])
    expect(searchStudyDecks(decks, '  drug\n clinical ')).toEqual([decks[2]])
    expect(searchStudyDecks(decks, 'dose clinical')).toEqual([])
  })

  it('handles null filenames, empty queries, empty libraries, and no matches', () => {
    expect(searchStudyDecks(decks, '   ')).toEqual(decks)
    expect(searchStudyDecks(decks, 'nonexistent')).toEqual([])
    expect(searchStudyDecks([], 'drug')).toEqual([])
    expect(searchStudyDecks([decks[1]], 'dose')).toEqual([decks[1]])
  })

  it('excludes pending-deletion folders without mutating or reordering results', () => {
    const found = searchStudyDecks(decks, 'drug', new Set(['folder-3']))
    expect(found).toEqual([decks[0]])
    expect(found[0]).toBe(decks[0])
    expect(found[0].modeCounts.mcq).toBe(5)
    expect(decks).toHaveLength(3)
  })

  it.each(['/my-reviewers', '/my-reviewers?view=decks', '/my-reviewers?view=subjects'])(
    'shows a labeled library-wide search on %s', location => {
      const html = renderLibrary(location)
      expect(html).toContain('Search study decks')
      expect(html).toContain('type="search"')
      expect(html).toContain('including those inside subject folders')
      expect(html).toContain('aria-describedby="study-deck-search-help"')
    },
  )

  it('restores the query from the URL with clear and loading controls', () => {
    const html = renderLibrary('/my-reviewers?view=decks&q=Drug%20metabolism')
    expect(html).toContain('value="Drug metabolism"')
    expect(html).toContain('aria-label="Clear study deck search"')
    expect(html).toContain('aria-label="Study deck search results"')
    expect(html).toContain('Searching your study decks…')
    expect(html).not.toContain('No matching study decks')
  })
})
