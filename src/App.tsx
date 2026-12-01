import { lazy, useEffect, type ReactNode } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { Layout, AuthLayout } from '@/components/Layout'
import { ProtectedRoute, PublicOnly } from '@/components/ProtectedRoute'
import { useAuth } from '@/context/AuthContext'
import LoginPage from '@/pages/LoginPage'
import RegisterPage from '@/pages/RegisterPage'
import LandingPage from '@/pages/LandingPage'

const OnboardingPage = lazy(() => import('@/pages/OnboardingPage'))
const DashboardPage = lazy(() => import('@/pages/DashboardPage'))
const BoardExamDashboardPage = lazy(() => import('@/pages/BoardExamDashboardPage'))
const MyReviewersPage = lazy(() => import('@/pages/MyReviewersPage'))
const ReviewerPage = lazy(() => import('@/pages/ReviewerPage'))
const PracticePage = lazy(() => import('@/pages/PracticePage'))
const MockExamPage = lazy(() => import('@/pages/MockExamPage'))
const AnalyticsPage = lazy(() => import('@/pages/AnalyticsPage'))
const LeaderboardPage = lazy(() => import('@/pages/LeaderboardPage'))
const FriendsPage = lazy(() => import('@/pages/FriendsPage'))
const AchievementsPage = lazy(() => import('@/pages/AchievementsPage'))
const SideBySideReader = lazy(() => import('@/pages/SideBySideReader'))
const RxRunner = lazy(() => import('@/components/RxRunner'))
const StudyToolsPage = lazy(() => import('@/pages/StudyToolsPage'))
const OfflineReviewPage = lazy(() => import('@/pages/OfflineReviewPage'))

function BoardExamModeRoute({ children }: { children: ReactNode }) {
  const { profile } = useAuth()
  return profile?.track === 'course' ? <Navigate to="/dashboard" replace /> : children
}

function StudyModeRoute({ children }: { children: ReactNode }) {
  const { profile } = useAuth()
  return profile?.track === 'board' ? <Navigate to="/board-exam" replace /> : children
}

export default function App() {
  const location = useLocation()

  useEffect(() => {
    document.querySelector<HTMLElement>('[data-route-main]')?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [location.pathname])

  return (
    <Routes>
      {/* Public landing page */}
      <Route path="/" element={<LandingPage />} />

      {/* Public routes with AuthLayout (centered card, no sidebar) */}
      <Route
        path="/login"
        element={
          <AuthLayout>
            <PublicOnly>
              <LoginPage />
            </PublicOnly>
          </AuthLayout>
        }
      />
      <Route
        path="/register"
        element={
          <AuthLayout>
            <PublicOnly>
              <RegisterPage />
            </PublicOnly>
          </AuthLayout>
        }
      />

      {/* Protected routes with Layout (sidebar + main content) */}
      <Route
        path="/onboarding"
        element={
          <Layout>
            <ProtectedRoute requireProfile={false}>
              <OnboardingPage />
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/dashboard"
        element={
          <Layout>
            <ProtectedRoute>
              <StudyModeRoute>
                <DashboardPage />
              </StudyModeRoute>
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/board-exam"
        element={
          <Layout>
            <ProtectedRoute>
              <BoardExamModeRoute>
                <BoardExamDashboardPage />
              </BoardExamModeRoute>
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/reviewer"
        element={
          <Layout>
            <ProtectedRoute>
              <ReviewerPage />
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/reviewers"
        element={
          <Layout>
            <ProtectedRoute>
              <MyReviewersPage />
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/practice"
        element={
          <Layout focus>
            <ProtectedRoute>
              <PracticePage />
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/mock"
        element={
          <Layout>
            <ProtectedRoute>
              <BoardExamModeRoute>
                <MockExamPage />
              </BoardExamModeRoute>
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/analytics"
        element={
          <Layout>
            <ProtectedRoute>
              <AnalyticsPage />
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/leaderboard"
        element={
          <Layout>
            <ProtectedRoute>
              <LeaderboardPage />
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/friends"
        element={
          <Layout>
            <ProtectedRoute>
              <FriendsPage />
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/achievements"
        element={
          <Layout>
            <ProtectedRoute>
              <AchievementsPage />
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/side-by-side"
        element={
          <Layout>
            <ProtectedRoute>
              <SideBySideReader />
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/side-by-side/:materialId"
        element={
          <Layout>
            <ProtectedRoute>
              <SideBySideReader />
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/game"
        element={
          <Layout focus>
            <ProtectedRoute>
              <RxRunner />
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/study-tools"
        element={
          <Layout>
            <ProtectedRoute>
              <StudyToolsPage />
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/offline"
        element={
          <Layout>
            <ProtectedRoute>
              <OfflineReviewPage />
            </ProtectedRoute>
          </Layout>
        }
      />

      {/* 404 */}
      <Route
        path="*"
        element={
          <Layout>
            <div className="container">
              <div className="card" style={{ textAlign: 'center', padding: 64 }}>
                Page not found.
              </div>
            </div>
          </Layout>
        }
      />
    </Routes>
  )
}
