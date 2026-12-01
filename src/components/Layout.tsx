import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Sidebar } from '@/components/Sidebar'
import { Brand } from '@/components/Brand'
import { useAuth } from '@/context/AuthContext'
import { getLevelProgress } from '@/lib/analytics'
import { Icon, Modal, TtsMascot, useToast } from '@/components/ui'
import { AccountAvatarPicker } from '@/components/AccountAvatarPicker'
import { ProfileAvatar } from '@/components/ProfileAvatar'
import { StudyModeSwitcher } from '@/components/StudyModeSwitcher'
import FloatingLiloChat from '@/components/FloatingLiloChat'
import { supabase } from '@/lib/supabase'

const pageNames: Record<string, string> = {
  '/dashboard': 'Overview',
  '/board-exam': 'PhLE readiness',
  '/reviewers': 'My reviewers',
  '/reviewer': 'Upload materials',
  '/side-by-side': 'Side by side',
  '/practice': 'Study mode',
  '/mock': 'Mock exam',
  '/analytics': 'Analytics',
  '/achievements': 'Achievements',
  '/game': 'Game mode',
  '/onboarding': 'Set up your profile'
}

export function Layout({ children, focus = false }: { children?: ReactNode; focus?: boolean }) {
  const { profile, user, signOut } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const { addToast } = useToast()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false)
  const [avatarPreviewOpen, setAvatarPreviewOpen] = useState(false)
  const [unreadFriendMessageCount, setUnreadFriendMessageCount] = useState(0)
  const [isDark, setIsDark] = useState(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('workspace-theme')
      if (stored === 'dark' || stored === 'light') return stored === 'dark'
      return true
    }
    return true
  })
  const mobileMenuButton = useRef<HTMLButtonElement>(null)
  const moreMenuRef = useRef<HTMLDetailsElement>(null)
  const accountMenuRef = useRef<HTMLDivElement>(null)
  const accountButtonRef = useRef<HTMLButtonElement>(null)
  const pageName =
    pageNames[location.pathname] || (location.pathname.startsWith('/side-by-side/') ? 'Reader' : 'Workspace')
  const isDashboard = location.pathname === '/dashboard' || location.pathname === '/board-exam'
  const homePath = profile?.track === 'board' ? '/board-exam' : '/dashboard'
  const isReviewersPage = location.pathname === '/reviewers' || location.pathname.startsWith('/side-by-side')
  const isGamePage = location.pathname === '/game'
  const isLeaderboardPage = location.pathname === '/leaderboard'
  const isMorePage = location.pathname === '/mock' || location.pathname === '/analytics'
  const accountName = profile?.full_name?.trim() || 'Pharmacy candidate'
  const accountFirstName = accountName.split(/\s+/)[0]
  const accountInitials = accountName.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
  const accountXp = Math.max(0, profile?.xp ?? 0)
  const accountLevelProgress = getLevelProgress(accountXp)

  const handleSignOut = async () => {
    setAccountMenuOpen(false)
    try {
      await signOut()
      navigate('/login')
    } catch (error) {
      addToast({
        type: 'error',
        title: 'Could not sign out',
        message: error instanceof Error ? error.message : 'Please try again.'
      })
    }
  }

  useEffect(() => {
    if (!profile?.id) return

    let active = true
    let updating = false
    let loggedFailure = false
    const updatePresence = async () => {
      if (!active || updating || document.visibilityState === 'hidden') return
      updating = true
      try {
        const { error } = await supabase.rpc('touch_my_presence')
        if (error) throw new Error(error.message)
        loggedFailure = false
      } catch (presenceError) {
        if (active && !loggedFailure) {
          console.error('Could not update online presence:', presenceError)
          loggedFailure = true
        }
      } finally {
        updating = false
      }
    }

    void updatePresence()
    const interval = window.setInterval(() => { void updatePresence() }, 30_000)
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void updatePresence()
    }
    window.addEventListener('focus', updatePresence)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      active = false
      window.clearInterval(interval)
      window.removeEventListener('focus', updatePresence)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [profile?.id])

  useEffect(() => {
    if (!profile?.id) {
      setUnreadFriendMessageCount(0)
      return
    }

    let active = true
    let updating = false
    let loggedFailure = false
    const updateUnreadCount = async () => {
      if (!active || updating || document.visibilityState === 'hidden') return
      updating = true
      try {
        const { data, error } = await supabase.rpc('get_unread_friend_message_count')
        if (error) throw new Error(error.message)
        if (typeof data !== 'number' || !Number.isInteger(data) || data < 0) {
          throw new Error('Unread message count was invalid.')
        }
        setUnreadFriendMessageCount(data)
        loggedFailure = false
      } catch (countError) {
        if (active && !loggedFailure) {
          console.error('Could not load unread friend message count:', countError)
          loggedFailure = true
        }
      } finally {
        updating = false
      }
    }

    void updateUnreadCount()
    const interval = window.setInterval(() => { void updateUnreadCount() }, 10_000)
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void updateUnreadCount()
    }
    window.addEventListener('focus', updateUnreadCount)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      active = false
      window.clearInterval(interval)
      window.removeEventListener('focus', updateUnreadCount)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [profile?.id])

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.remove('light')
      document.documentElement.classList.add('dark')
    } else {
      document.documentElement.classList.remove('dark')
      document.documentElement.classList.add('light')
    }
    localStorage.setItem('workspace-theme', isDark ? 'dark' : 'light')
  }, [isDark])

  const toggleTheme = () => setIsDark(d => !d)

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 901px)')
    const onBreakpointChange = (event: MediaQueryListEvent) => {
      if (event.matches) setMobileOpen(false)
    }
    desktop.addEventListener('change', onBreakpointChange)
    return () => desktop.removeEventListener('change', onBreakpointChange)
  }, [])

  useEffect(() => {
    if (!mobileOpen) return
    const sidebar = document.getElementById('main-sidebar')
    sidebar?.querySelector<HTMLButtonElement>('.sidebar-toggle')?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileOpen(false)
        return
      }
      if (event.key !== 'Tab' || !sidebar) return
      const focusable = Array.from(sidebar.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')).filter(
        (element) => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden'
      )
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last?.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first?.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      if (window.innerWidth <= 900) mobileMenuButton.current?.focus()
    }
  }, [mobileOpen])

  useEffect(() => {
    if (!accountMenuOpen) return
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (avatarPreviewOpen) return
      if (!accountMenuRef.current?.contains(event.target as Node)) setAccountMenuOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setAccountMenuOpen(false)
      accountButtonRef.current?.focus()
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [accountMenuOpen, avatarPreviewOpen])

  return (
    <div className={`app-shell${collapsed ? ' is-collapsed' : ''}${focus ? ' app-shell--focus' : ''}${isDark ? ' app-shell--navy' : ''}${isDashboard && isDark ? ' app-shell--dashboard' : ''}`}>
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      {!focus && (
        <>
          <div className="mobile-topbar">
            <button
              ref={mobileMenuButton}
              className="mobile-toggle"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              aria-controls="main-sidebar"
              aria-expanded={mobileOpen}
            >
              <Icon name="menu" size={21} />
            </button>
            <Brand to={homePath} />
            <span className="mobile-topbar-label">
              {profile?.track === 'course' ? 'BS PHARMACY · STUDY MODE' : profile ? 'BS PHARMACY · BOARD EXAM MODE' : 'BS PHARMACY'}
            </span>
          </div>

          <Sidebar
            open={mobileOpen}
            collapsed={collapsed}
            onNavigate={() => setMobileOpen(false)}
            onToggle={() => {
              if (window.innerWidth <= 900) setMobileOpen(false)
              else setCollapsed((value) => !value)
            }}
          />

          {mobileOpen && (
            <button className="sidebar-backdrop" onClick={() => setMobileOpen(false)} aria-label="Close menu" />
          )}
        </>
      )}

      <main className="app-main" id="main-content" tabIndex={-1} aria-label={pageName} data-route-main>
        {!focus && (
          <div className="workspace-topbar">
            <div className="workspace-topbar-brand">
              <Brand to={homePath} />
            </div>
            <nav className="workspace-primary-nav" aria-label="Primary navigation">
              <Link
                to={homePath}
                className={`workspace-primary-nav-link${isDashboard ? ' active' : ''}`}
                aria-current={isDashboard ? 'page' : undefined}
              >
                {profile?.track === 'board' ? 'PhLE overview' : 'Overview'}
              </Link>
              <Link
                to="/reviewers"
                className={`workspace-primary-nav-link${isReviewersPage ? ' active' : ''}`}
                aria-current={isReviewersPage ? 'page' : undefined}
              >
                My Reviewers
              </Link>
              <Link
                to="/game"
                className={`workspace-primary-nav-link${isGamePage ? ' active' : ''}`}
                aria-current={isGamePage ? 'page' : undefined}
              >
                Game Mode
              </Link>
              <Link
                to="/leaderboard"
                className={`workspace-primary-nav-link${isLeaderboardPage ? ' active' : ''}`}
                aria-current={isLeaderboardPage ? 'page' : undefined}
              >
                Leaderboards
              </Link>
              <details ref={moreMenuRef} className="workspace-primary-more">
                <summary className={`workspace-primary-nav-link${isMorePage ? ' active' : ''}`}>
                  More
                  <Icon name="chevron-down" size={14} aria-hidden="true" />
                </summary>
                <div className="workspace-primary-more-menu">
                  {profile?.track !== 'course' && (
                    <Link to="/mock" onClick={(event) => event.currentTarget.closest('details')?.removeAttribute('open')}>
                      Mock exam
                    </Link>
                  )}
                  <Link to="/analytics" onClick={(event) => event.currentTarget.closest('details')?.removeAttribute('open')}>
                    Analytics
                  </Link>
                  <StudyModeSwitcher
                    className="workspace-primary-more-mode"
                    onModeChanged={() => moreMenuRef.current?.removeAttribute('open')}
                  />
                </div>
              </details>
            </nav>
            <div className="workspace-breadcrumb">
              <span>PHARMACY STUDY SPACE</span>
              <Icon name="chevron-right" size={14} />
              <strong>{pageName}</strong>
            </div>
            <div className="workspace-topbar-right">
              <div className="workspace-primary-actions">
                <Link to="/reviewer?tab=upload" className="workspace-upload-link">
                  <Icon name="upload" size={16} aria-hidden="true" />
                  <span>Upload</span>
                </Link>
                <Link
                  to="/friends"
                  className={`workspace-nav-icon-link${location.pathname === '/friends' ? ' active' : ''}`}
                  aria-label={unreadFriendMessageCount > 0
                    ? `Friends, ${unreadFriendMessageCount} unread ${unreadFriendMessageCount === 1 ? 'message' : 'messages'}`
                    : 'Friends'}
                  aria-current={location.pathname === '/friends' ? 'page' : undefined}
                  title={unreadFriendMessageCount > 0
                    ? `Friends · ${unreadFriendMessageCount} unread ${unreadFriendMessageCount === 1 ? 'message' : 'messages'}`
                    : 'Friends'}
                >
                  <Icon name="users" size={18} aria-hidden="true" />
                  <span>Friends</span>
                  {unreadFriendMessageCount > 0 && (
                    <span className="workspace-unread-badge" aria-hidden="true">
                      {Math.min(unreadFriendMessageCount, 99)}
                    </span>
                  )}
                </Link>
                <Link
                  to="/achievements"
                  className={`workspace-nav-icon-link${location.pathname === '/achievements' ? ' active' : ''}`}
                  aria-label="Achievements"
                  aria-current={location.pathname === '/achievements' ? 'page' : undefined}
                  title="Achievements"
                >
                  <Icon name="trophy" size={18} aria-hidden="true" />
                  <span>Achievements</span>
                </Link>
              </div>
              <span className="workspace-date">
                <Icon name="calendar" size={16} />
                {new Date().toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}
              </span>
              <button
                className="theme-toggle min-touch touch-manipulation"
                onClick={toggleTheme}
                aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                aria-pressed={isDark}
              >
                <Icon name={isDark ? 'sun' : 'moon'} size={16} />
                <span>{isDark ? 'Light' : 'Dark'}</span>
              </button>
              {profile && (
                <div className="workspace-account" ref={accountMenuRef}>
                  <button
                    ref={accountButtonRef}
                    className="workspace-account-trigger"
                    type="button"
                    aria-label={`Account menu for ${accountName}`}
                    aria-expanded={accountMenuOpen}
                    aria-controls="workspace-account-panel"
                    onClick={() => setAccountMenuOpen((open) => !open)}
                  >
                    <ProfileAvatar
                      className="workspace-account-avatar"
                      avatarId={profile.avatar_id}
                      avatarPath={profile.avatar_path}
                      avatarBorderId={profile.avatar_border}
                      initials={accountInitials}
                    />
                    <span className="workspace-account-trigger-name">{accountFirstName}</span>
                    <Icon name="chevron-down" size={14} aria-hidden="true" />
                  </button>
                  <div
                    id="workspace-account-panel"
                    className="workspace-account-panel"
                    role="region"
                    aria-label="Account details"
                    hidden={!accountMenuOpen}
                  >
                    <div className="workspace-account-profile">
                      <button
                        type="button"
                        className="workspace-account-panel-avatar-button"
                        aria-label={`Expand ${accountName}'s profile picture`}
                        aria-haspopup="dialog"
                        onClick={() => setAvatarPreviewOpen(true)}
                      >
                        <ProfileAvatar
                          className="workspace-account-panel-avatar"
                          avatarId={profile.avatar_id}
                          avatarPath={profile.avatar_path}
                          avatarBorderId={profile.avatar_border}
                          initials={accountInitials}
                        />
                      </button>
                      <div className="workspace-account-identity">
                        <strong>{accountName}</strong>
                        {user?.email && <span>{user.email}</span>}
                        <small>{profile.track === 'course' ? 'Study mode' : 'Board Exam mode'}</small>
                      </div>
                    </div>
                    <button
                      className="workspace-account-avatar-edit"
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false)
                        setAvatarPickerOpen(true)
                      }}
                    >
                      <Icon name="image" size={16} aria-hidden="true" />
                      Change avatar
                    </button>
                    <div className="workspace-account-study-level">
                      <div className="workspace-account-study-level-heading">
                        <span>Study level</span>
                        <strong>{accountLevelProgress.level}</strong>
                      </div>
                      <div className="workspace-account-xp">
                        <div className="workspace-account-xp-copy">
                          <span>{accountLevelProgress.xpIntoLevel} / {accountLevelProgress.xpRequired} XP</span>
                          <strong>{accountLevelProgress.xpRemaining} XP to level up</strong>
                        </div>
                        <div
                          className="workspace-account-xp-track"
                          role="progressbar"
                          aria-label={`Progress to level ${accountLevelProgress.level + 1}`}
                          aria-valuemin={0}
                          aria-valuemax={accountLevelProgress.xpRequired}
                          aria-valuenow={accountLevelProgress.xpIntoLevel}
                        >
                          <span style={{ width: `${accountLevelProgress.progressPercent}%` }} />
                        </div>
                        <small>{accountXp} XP earned total</small>
                      </div>
                    </div>
                    {user && (
                      <button className="workspace-account-signout" type="button" onClick={handleSignOut}>
                        <Icon name="logout" size={16} aria-hidden="true" />
                        Sign out
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
        {profile && (
          <Modal
            open={avatarPreviewOpen}
            onClose={() => setAvatarPreviewOpen(false)}
            title={`${accountName}'s profile picture`}
            size="sm"
            className="workspace-avatar-preview-modal"
          >
            <div className="workspace-avatar-preview">
              <ProfileAvatar
                className="workspace-avatar-preview-image"
                avatarId={profile.avatar_id}
                avatarPath={profile.avatar_path}
                avatarBorderId={profile.avatar_border}
                initials={accountInitials}
              />
            </div>
          </Modal>
        )}
        {profile && <AccountAvatarPicker open={avatarPickerOpen} onClose={() => setAvatarPickerOpen(false)} />}
        <div className={`workspace-content${focus ? ' workspace-content--focus' : ''}`}>
          <Suspense
            fallback={
              <div className="container workspace-loading" role="status">
                Loading your study space…
              </div>
            }
          >
            <Outlet />
            {children}
          </Suspense>
        </div>
      </main>
      {profile && (
        <FloatingLiloChat program={profile.board_program} track={profile.track ?? 'board'} />
      )}
    </div>
  )
}

export function AuthLayout({ children }: { children?: ReactNode }) {
  const location = useLocation()
  const isRegister = location.pathname === '/register'

  return (
    <div className={`public-auth${isRegister ? ' public-auth--register' : ''}`}>
      <a className="public-skip" href="#auth-content">
        Skip to form
      </a>
      <header className="public-auth-header">
        <Brand />
        <div>
          <span>
            {isRegister ? 'Already part of Pharmora?' : 'New to Pharmora?'}
          </span>
          <Link to={isRegister ? '/login' : '/register'}>
            {isRegister ? 'Log in' : 'Create account'} <Icon name="arrow-right" size={15} />
          </Link>
        </div>
      </header>
      <div className="public-auth-grid">
        <aside
          className="public-auth-story"
          aria-label="Your pharmacy study companion"
        >
          <span className="public-pill">
            <Icon name="sparkles" size={15} /> Your next chapter starts here
          </span>
          <h2>
            {isRegister ? (
              <>
                Big dreams.
                <br />
                Small steps.
                <br />
                <em>Let’s get you there.</em>
              </>
            ) : (
              <>
                A fresh session.
                <br />A clearer mind.
                <br />
                <em>You’ve got this.</em>
              </>
            )}
          </h2>
          <p>
            Your notes, a little practice, and a study companion
            <br className="public-auth-linebreak" /> that’s with you all the way
            to RPh.
          </p>
          <div className="public-auth-mascot">
            <span className="public-auth-mascot-circle" />
            <span className="public-auth-float public-auth-float--one">
              <Icon name="book-open" size={18} /> Make it stick.
            </span>
            <span className="public-auth-lilo-equipped">
              <TtsMascot size={215} variant="square" label="Dr. Hoot, your owl study companion" />
            </span>
            <span className="public-auth-float public-auth-float--two">
              <Icon name="brain" size={18} /> One concept at a time.
            </span>
          </div>
          <div className="public-auth-story-footer">
            <span>
              <Icon name="check" size={15} /> Your own materials
            </span>
            <span>
              <Icon name="check" size={15} /> Your own pace
            </span>
            <span>
              <Icon name="check" size={15} /> Real progress
            </span>
          </div>
        </aside>
        <main
          id="auth-content"
          className="public-auth-main"
          tabIndex={-1}
          aria-label={isRegister ? 'Create account' : 'Log in'}
          data-route-main
        >
          <div className="public-auth-form-wrap">
            <Link to="/" className="public-auth-back">
              <Icon name="arrow-left" size={15} /> Back to home
            </Link>
            {children || <Outlet />}
            <ul className="public-auth-inclusions" aria-label="What your account includes">
              <li>
                <Icon name="graduation-cap" size={16} /> Study mode for your coursework
              </li>
              <li>
                <Icon name="book-open" size={16} /> Board Exam mode for PhLE
              </li>
              <li>
                <Icon name="folder" size={16} /> Your own uploaded materials
              </li>
              <li>
                <Icon name="sparkles" size={16} /> Dr. Hoot, your AI companion
              </li>
            </ul>
            <p className="public-auth-security">
              <Icon name="shield-check" size={15} /> A focused space for BS Pharmacy study
              and PhLE review.
            </p>
          </div>
        </main>
      </div>
      <footer className="public-auth-footer">
        <span>© {new Date().getFullYear()} Pharmora AI</span>
        <span>Built for BS Pharmacy and PhLE preparation.</span>
      </footer>
    </div>
  )
}

export default Layout
