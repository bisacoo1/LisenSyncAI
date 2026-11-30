import { renderToStaticMarkup } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom/server'
import { describe, expect, it, vi } from 'vitest'
import LandingPage from '../src/pages/LandingPage'
import LoginPage from '../src/pages/LoginPage'
import RegisterPage from '../src/pages/RegisterPage'
import { StudyPreview } from '../src/components/StudyPreview'
import { StudyModeSwitcher } from '../src/components/StudyModeSwitcher'
import { ToastProvider } from '../src/components/ui'

const auth = vi.hoisted(() => ({
  user: null as { id: string } | null,
  profile: null as { id: string; track: 'board' | 'course' } | null,
  setStudyTrack: async () => undefined,
}))
vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({ ...auth, refreshProfile: vi.fn() }),
  upsertProfile: vi.fn(),
}))

function renderPage(page: React.ReactNode, location = '/') {
  return renderToStaticMarkup(
    <StaticRouter location={location}>
      <ToastProvider>{page}</ToastProvider>
    </StaticRouter>
  )
}

describe('public study experience', () => {
  it('promotes both study modes and routes new visitors to one account', () => {
    auth.user = null
    const html = renderPage(<LandingPage />)
    expect(html).toContain('Study mode')
    expect(html).toContain('Board Exam mode')
    expect(html).toContain('Prepare across all six PhLE modules.')
    expect(html).toContain('href="/register"')
    expect(html).not.toMatch(/href="\/register\?track=/)
    expect(html).toContain('href="/login"')
    expect(html).toContain('aria-controls="public-mobile-nav"')
  })

  it('shows the six PRC-weighted PhLE modules', () => {
    const html = renderPage(<LandingPage />)
    expect((html.match(/class="public-board-module"/g) || [])).toHaveLength(6)
    expect(html).toContain('Pharmaceutical Chemistry')
    expect(html).toContain('Quality Assurance/Quality Control')
    expect(html).toContain('20%')
    expect((html.match(/>17\.5%<\/strong>/g) || [])).toHaveLength(2)
  })

  it('takes signed-in students back to their workspace', () => {
    auth.user = { id: 'test-student' }
    const html = renderPage(<LandingPage />)
    expect(html).toContain('Go to my workspace')
    expect(html).toContain('href="/dashboard"')
    expect(html).not.toContain('Create account')
    auth.user = null
  })

  it('shows a course-mode example, not real student progress', () => {
    const html = renderToStaticMarkup(<StudyPreview />)
    expect(html).toContain('Example preview')
    expect(html).toContain('Sample question')
    expect(html).toContain('aria-live="polite"')
    expect((html.match(/aria-pressed="false"/g) || []).length).toBe(3)
    expect(html).toContain('Study mode progress')
    expect(html).not.toContain('PhLE')
  })
})

describe('account forms', () => {
  it('retains labeled login fields and password visibility control', () => {
    const html = renderPage(<LoginPage />, '/login')
    expect(html).toContain('Email address')
    expect(html).toContain('type="email"')
    expect(html).toContain('autoComplete="current-password"')
    expect(html).toContain('aria-label="Show password"')
    expect(html).toContain('href="/register"')
    expect(html).toContain('type="submit"')
  })

  it('creates one account without selecting a study mode during registration', () => {
    const html = renderPage(<RegisterPage />, '/register')
    expect(html).not.toContain('How are you preparing?')
    expect(html).not.toContain('value="course"')
    expect(html).not.toContain('value="board"')
    expect(html).toContain('autoComplete="new-password"')
    expect(html).toContain('minLength="6"')
  })

  it('lets an existing account select either mode in the workspace', () => {
    auth.profile = { id: 'test-student', track: 'course' }
    const html = renderPage(<StudyModeSwitcher />)
    expect(html).toContain('Current mode')
    expect(html).toMatch(/<option value="course" selected="">Study mode<\/option>/)
    expect(html).toContain('<option value="board">Board Exam mode</option>')
    auth.profile = null
  })
})
