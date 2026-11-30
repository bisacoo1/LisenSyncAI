import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import { Button, Icon, Skeleton } from '@/components/ui'
import { AnimatedNumber } from '@/components/ui/AnimatedNumber'
import { getProgram } from '@/lib/syllabus'
import { computeMockSubjectPerformance, selectLatestScoredMockExam } from '@/lib/boardReadiness'
import { supabase } from '@/lib/supabase'
import { PASSING_RATE, type MockExam, type MockExamItem } from '@/types'

export default function BoardExamDashboardPage() {
  const { profile } = useAuth()
  const program = profile ? getProgram(profile.board_program) : null
  const [recentExams, setRecentExams] = useState<MockExam[]>([])
  const [inProgressMock, setInProgressMock] = useState(false)
  const [latestExamItems, setLatestExamItems] = useState<Pick<MockExamItem, 'subject' | 'is_correct'>[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadCount, setReloadCount] = useState(0)

  useEffect(() => {
    if (!profile) return
    let active = true
    setLoading(true)
    setLoadError(null)

    void (async () => {
      try {
        const [submittedResult, inProgressResult] = await Promise.all([
          supabase.from('mock_exams').select('*')
            .eq('user_id', profile.id)
            .eq('status', 'submitted')
            .order('submitted_at', { ascending: false })
            .limit(5),
          supabase.from('mock_exams').select('id')
            .eq('user_id', profile.id)
            .eq('status', 'in_progress')
            .order('started_at', { ascending: false })
            .limit(1)
            .maybeSingle(),
        ])
        if (submittedResult.error) throw submittedResult.error
        if (inProgressResult.error) throw inProgressResult.error

        const exams = (submittedResult.data as MockExam[] | null) || []
        const latest = selectLatestScoredMockExam(exams)
        let items: Pick<MockExamItem, 'subject' | 'is_correct'>[] = []
        if (latest) {
          const itemResult = await supabase.from('mock_exam_items')
            .select('subject,is_correct')
            .eq('exam_id', latest.id)
          if (itemResult.error) throw itemResult.error
          items = itemResult.data || []
        }

        if (!active) return
        setRecentExams(exams.filter(exam => exam.status === 'submitted' && exam.score != null && Number.isFinite(exam.score)))
        setInProgressMock(Boolean(inProgressResult.data))
        setLatestExamItems(items)
      } catch (error) {
        if (!active) return
        const message = error instanceof Error ? error.message : 'Please check your connection and try again.'
        setLoadError(message)
      } finally {
        if (active) setLoading(false)
      }
    })()

    return () => { active = false }
  }, [profile?.id, reloadCount])

  const latestExam = useMemo(() => selectLatestScoredMockExam(recentExams), [recentExams])
  const subjectPerformance = useMemo(() => computeMockSubjectPerformance(latestExamItems), [latestExamItems])
  const weakestSubject = subjectPerformance[0]
  const latestScore = latestExam?.score ?? null
  const scoreFill = latestScore == null ? 0 : Math.max(0, Math.min(latestScore, 100))

  if (!profile || !program) return null

  if (loadError) {
    return (
      <div className="dashboard-page board-exam-page">
        <header className="dashboard-heading">
          <div>
            <div className="section-kicker"><span className="eyebrow-dot" /> Board Exam mode</div>
            <h1>Your <em>PhLE readiness.</em></h1>
            <p>Readiness is measured by your submitted mock board exam scores.</p>
          </div>
        </header>
        <div className="dashboard-load-error" role="alert">
          <Icon name="alert-circle" size={22} />
          <div>
            <strong>Unable to load your mock exam results</strong>
            <p>{loadError}</p>
            <Button variant="primary" onClick={() => setReloadCount(value => value + 1)}>Try again</Button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="dashboard-page board-exam-page">
      <header className="dashboard-heading">
        <div>
          <div className="section-kicker"><span className="eyebrow-dot" /> Board Exam mode</div>
          <h1>Your <em>PhLE readiness.</em></h1>
          <p>Prepare for the licensure exam with timed simulations and a roadmap based on your mock exam results.</p>
        </div>
        <Link to="/mock" className="workspace-primary-link">
          {inProgressMock ? 'Resume mock exam' : 'Take a mock exam'}
          <Icon name="arrow-right" size={17} />
        </Link>
      </header>

      <section className="board-exam-overview-grid" aria-label="Board exam readiness overview">
        <div className="readiness-panel board-exam-readiness" aria-labelledby="board-readiness-title">
          <div className="readiness-topline">
            <h2 id="board-readiness-title"><Icon name="target" size={16} /> PhLE readiness</h2>
            <span>Mock exam only</span>
          </div>
          <div className="readiness-body">
            <div className="readiness-copy">
              <div className="readiness-label">Latest submitted mock score</div>
              <div className="readiness-score">
                {loading
                  ? '—'
                  : latestScore == null
                    ? '—'
                    : <AnimatedNumber value={latestScore} suffix="%" duration={1100} />}
              </div>
              <p>
                {loading
                  ? 'Loading your mock exam results…'
                  : latestExam
                    ? latestExam.passed == null
                      ? 'Your latest mock score is recorded. Review the module results to guide your next review.'
                      : latestExam.passed
                      ? 'You met the passing rule on your latest simulation. Keep checking your readiness with full mock exams.'
                      : 'Your latest simulation is below the passing rule. Use its module results to guide your next review.'
                    : 'Take and submit a timed PhLE mock exam to establish your readiness score.'}
              </p>
            </div>
            <div
              className="readiness-orbit"
              role="img"
              style={{ ['--readiness-fill' as string]: `${scoreFill}%` } as CSSProperties}
              aria-label={latestExam ? `Latest mock exam score ${latestScore} percent` : 'No submitted mock exam score yet'}
            >
              <div>
                <Icon name={latestExam?.passed ? 'check-circle' : 'target'} size={20} />
                <strong>{PASSING_RATE}%</strong>
                <span>PhLE target</span>
              </div>
            </div>
          </div>
          <div className="readiness-progress-label">
            <span>{latestExam ? `Latest mock: ${latestScore}%` : 'No mock score yet'}</span>
            <span>Passing benchmark {PASSING_RATE}%</span>
          </div>
          <div
            className="readiness-progress"
            role={latestExam ? 'progressbar' : undefined}
            aria-label={latestExam ? 'Latest mock exam score' : undefined}
            aria-valuemin={latestExam ? 0 : undefined}
            aria-valuemax={latestExam ? 100 : undefined}
            aria-valuenow={latestExam ? latestScore ?? undefined : undefined}
            aria-hidden={latestExam ? undefined : true}
          >
            <span style={{ width: `${scoreFill}%` }} />
            <i />
          </div>
          <div className="readiness-bottom">
            <span>
              <strong>{loading ? '—' : <AnimatedNumber value={recentExams.length} duration={900} />}</strong> submitted mock exams
            </span>
            <span>
              <strong>{latestExam?.passed == null ? '—' : latestExam.passed ? 'Passed' : 'Not passed'}</strong> latest result
            </span>
          </div>
        </div>

        <section className="board-exam-history-panel" aria-labelledby="board-exam-history-title">
          <div className="dashboard-section-heading">
            <div>
              <h2 id="board-exam-history-title">Mock exam history</h2>
              <p className="dashboard-section-subtitle">Your recent submitted PhLE simulations.</p>
            </div>
            <Link to="/analytics" className="section-link">View analytics <Icon name="arrow-right" size={15} /></Link>
          </div>
          {loading ? (
            <div className="board-exam-history-loading" aria-label="Loading mock exam history">
              <Skeleton variant="text" width={220} />
              <Skeleton variant="text" width={180} />
              <Skeleton variant="text" width={200} />
            </div>
          ) : recentExams.length ? (
            <ol className="board-exam-history-list">
              {recentExams.slice(0, 5).map(exam => (
                <li key={exam.id}>
                  <span className={`board-exam-history-result${exam.passed === true ? ' is-passed' : exam.passed === false ? ' is-below' : ''}`} aria-hidden="true">
                  <Icon name={exam.passed === true ? 'check' : exam.passed === false ? 'x' : 'info'} size={14} />
                  </span>
                  <span className="board-exam-history-copy">
                    <strong>{exam.title}</strong>
                    <small>{exam.submitted_at ? new Date(exam.submitted_at).toLocaleDateString() : 'Date unavailable'}</small>
                  </span>
                  <span className="board-exam-history-score">{exam.score}%</span>
                </li>
              ))}
            </ol>
          ) : (
            <div className="board-exam-history-empty">
              <Icon name="timer" size={22} />
              <p>Your submitted mock exams and scores will appear here.</p>
              <Link to="/mock">Start your first simulation <Icon name="arrow-right" size={14} /></Link>
            </div>
          )}
        </section>
      </section>

      <section className="dashboard-section board-exam-roadmap" aria-labelledby="board-roadmap-title">
        <div className="dashboard-section-heading">
          <div>
            <h2 id="board-roadmap-title">Board exam roadmap</h2>
            <p className="dashboard-section-subtitle">
              {latestExam
                ? `Your next focus comes from your latest ${latestScore}% mock exam.`
                : 'Build your PhLE plan around timed mock exam results, not practice-mode accuracy.'}
            </p>
          </div>
          <span className="study-plan-goal">PRC · {program.subjects.length} modules</span>
        </div>
        {loading ? (
          <div className="study-plan-loading" aria-label="Preparing your board exam roadmap">
            <Skeleton variant="text" width={260} />
            <Skeleton variant="text" width={190} />
          </div>
        ) : !latestExam ? (
          <div className="board-exam-roadmap-empty">
            <span className="board-exam-roadmap-node" aria-hidden="true"><Icon name="timer" size={18} /></span>
            <div>
              <strong>{inProgressMock ? 'Finish your baseline mock exam' : 'Start with a baseline mock exam'}</strong>
              <p>{inProgressMock
                ? 'Complete your timed simulation to get a PhLE readiness score and module-by-module results.'
                : 'Submit a full timed simulation to establish your score and reveal which modules to prioritize.'}</p>
            </div>
            <Link to="/mock" className="study-plan-step-action">
              {inProgressMock ? 'Resume exam' : 'Start mock exam'} <Icon name="arrow-right" size={15} />
            </Link>
          </div>
        ) : (
          <ol className="board-exam-roadmap-list">
            {inProgressMock && (
              <li>
                <span className="board-exam-roadmap-node" aria-hidden="true"><Icon name="timer" size={18} /></span>
                <div>
                  <span className="dashboard-roadmap-step-label">Up next</span>
                  <strong>Finish your in-progress mock exam</strong>
                  <p>Complete the simulation to update your readiness score.</p>
                </div>
                <Link to="/mock" className="study-plan-step-action">Resume exam <Icon name="arrow-right" size={15} /></Link>
              </li>
            )}
            <li>
              <span className="board-exam-roadmap-node" aria-hidden="true"><Icon name={weakestSubject ? 'brain' : 'bar-chart'} size={18} /></span>
              <div>
                <span className="dashboard-roadmap-step-label">{inProgressMock ? 'Then' : 'Step 1'}</span>
                <strong>{weakestSubject ? `Review ${weakestSubject.subject}` : 'Review your latest mock results'}</strong>
                <p>{weakestSubject
                  ? `Your lowest module on the latest mock was ${weakestSubject.percent}% (${weakestSubject.correct}/${weakestSubject.total} correct).`
                  : 'Use your latest submission to identify the subjects that need more attention.'}</p>
              </div>
              <Link
                to={weakestSubject ? `/practice?subject=${encodeURIComponent(weakestSubject.subject)}` : '/analytics'}
                className="study-plan-step-action"
              >
                {weakestSubject ? 'Review module' : 'View results'} <Icon name="arrow-right" size={15} />
              </Link>
            </li>
            <li>
              <span className="board-exam-roadmap-node" aria-hidden="true"><Icon name="target" size={18} /></span>
              <div>
                <span className="dashboard-roadmap-step-label">{inProgressMock ? 'After review' : 'Step 2'}</span>
                <strong>{latestExam.passed ? 'Keep your readiness current' : 'Recheck your readiness'}</strong>
                <p>Take another full mock exam. Only a submitted mock score updates your PhLE readiness.</p>
              </div>
              <Link to="/mock" className="study-plan-step-action">Take another mock <Icon name="arrow-right" size={15} /></Link>
            </li>
          </ol>
        )}
      </section>

      <p className="board-exam-score-note">
        <Icon name="info" size={15} />
        Practice questions and flashcards help you study, but they do not change this PhLE readiness score.
      </p>
    </div>
  )
}
