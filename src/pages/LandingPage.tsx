import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon, TtsMascot } from '@/components/ui'
import { Brand } from '@/components/Brand'
import { StudyPreview } from '@/components/StudyPreview'
import { useAuth } from '@/context/AuthContext'
import { PHARMACY_PROGRAM } from '@/lib/syllabus'

const faqs = [
  {
    question: 'Who is Pharmora for?',
    answer:
      'Pharmora is for BS Pharmacy students and Pharmacists Licensure Examination reviewees. One account includes Study mode and Board Exam mode.',
  },
  {
    question: 'Can I switch between Study mode and Board Exam mode?',
    answer:
      'Yes. Create one account, then switch modes anytime from your workspace. Your account and study progress stay together.',
  },
  {
    question: 'Can I use my own lecture notes and reviewers?',
    answer:
      'Yes. Upload your supported study documents or photos, or paste your notes. Pharmora uses your material to build study sets, so you can practice the topics you’re actually learning.',
  },
  {
    question: 'How does the AI study companion help?',
    answer:
      'Dr. Hoot can explain concepts, help you work through questions, and read study explanations aloud. AI can make mistakes, so always check important information against your course materials and authoritative pharmacy references.',
  },
  {
    question: 'Can I study on my phone?',
    answer:
      'Yes. Pharmora works in your browser on mobile, tablet, and desktop. Sign in to your account to keep your study materials and progress together.',
  },
]

const readinessRows = [
  { label: 'General weighted average', value: '84%' },
  { label: 'Modules at or above 50%', value: '6 / 6' },
  { label: 'Practice questions answered', value: '1,240' },
  { label: 'Mock exam attempts', value: '3' },
]

export default function LandingPage() {
  const { user } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const registerHref = user ? '/dashboard' : '/register'

  useEffect(() => {
    if (!menuOpen) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        document.getElementById('public-menu-toggle')?.focus()
      }
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [menuOpen])

  return (
    <div className="public-site">
      <a href="#main-content" className="public-skip">
        Skip to content
      </a>
      <header className="public-header">
        <div className="public-wrap public-header-inner">
          <Brand subtitle="BS PHARMACY · PhLE" />
          <nav className="public-desktop-nav" aria-label="Main navigation">
            <a href="#how-it-works">How it works</a>
            <a href="#study-mode">Study mode</a>
            <a href="#board-exam-mode">Board Exam mode</a>
            <a href="#meet-dr-hoot">
              Meet Dr. Hoot <span className="public-new">AI tutor</span>
            </a>
          </nav>
          <div className="public-header-actions">
            <Link
              className="public-login-link"
              to={user ? '/dashboard' : '/login'}
            >
              {user ? 'My workspace' : 'Log in'}
            </Link>
            <Link
              className="public-button public-button--small"
              to={registerHref}
            >
              {user ? 'Keep learning' : 'Get started'}
              <Icon name="arrow-right" size={16} />
            </Link>
            <button
              id="public-menu-toggle"
              type="button"
              className="public-menu-toggle"
              aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
              aria-expanded={menuOpen}
              aria-controls="public-mobile-nav"
              onClick={() => setMenuOpen(!menuOpen)}
            >
              {menuOpen ? <Icon name="x" size={22} /> : <Icon name="menu" size={22} />}
            </button>
          </div>
        </div>
        <nav
          id="public-mobile-nav"
          className="public-mobile-nav"
          aria-label="Mobile navigation"
          hidden={!menuOpen}
        >
          <a href="#how-it-works" onClick={() => setMenuOpen(false)}>
            How it works
          </a>
          <a href="#study-mode" onClick={() => setMenuOpen(false)}>
            Study mode
          </a>
          <a href="#board-exam-mode" onClick={() => setMenuOpen(false)}>
            Board Exam mode
          </a>
          <a href="#meet-dr-hoot" onClick={() => setMenuOpen(false)}>
            Meet Dr. Hoot
          </a>
          <Link to="/login">Log in</Link>
        </nav>
      </header>
      <main id="main-content" tabIndex={-1} data-route-main>
        <section
          className="public-hero public-wrap"
          aria-labelledby="hero-title"
        >
          <div className="public-hero-copy">
            <span className="public-pill">
              <span className="public-status-dot" /> A smarter study space for
              pharmacy students and PhLE reviewees
            </span>
            <h1 id="hero-title">
              Study pharmacy.
              <br />
              <span className="public-hero-accent">Prepare for PhLE.</span>
            </h1>
            <p>
              One Pharmora account for your BS Pharmacy coursework and
              Pharmacists Licensure Examination prep. Choose a mode when you
              study, and switch whenever you’re ready.
            </p>
            <div className="public-hero-actions">
              <Link className="public-button" to={registerHref}>
                {user ? 'Go to my workspace' : 'Create one account'}
                <Icon name="arrow-right" size={18} />
              </Link>
              <a className="public-text-link" href="#how-it-works">
                See how it works <Icon name="arrow-down" size={16} />
              </a>
            </div>
            <div className="public-hero-stats">
              <div className="public-stat">
                <span className="public-stat-num">6</span>
                <span className="public-stat-label">PRC-weighted PhLE modules</span>
              </div>
              <div className="public-stat">
                <span className="public-stat-num">2</span>
                <span className="public-stat-label">Study modes, one account</span>
              </div>
              <div className="public-stat">
                <span className="public-stat-num">1</span>
                <span className="public-stat-label">Set of your own materials</span>
              </div>
            </div>
          </div>
          <div className="public-hero-visual">
            <div className="public-preview-note">
              <Icon name="sparkles" size={15} /> Try a sample question
            </div>
            <StudyPreview />
            <div className="public-lilo-note">
              <TtsMascot size={47} variant="round" label="Dr. Hoot, your owl study companion" />
              <div>
                <strong>Ask me to explain a topic.</strong>
                <span>I can also help you practice questions.</span>
              </div>
              <span className="public-lilo-sparkle">
                <Icon name="sparkles" size={19} />
              </span>
            </div>
          </div>
        </section>
        <section className="public-proof" aria-label="Study tools">
          <div className="public-wrap">
            <p>One account. Two ways to study pharmacy.</p>
            <div className="public-proof-tools">
              <span>
                <Icon name="book-open" size={24} />
                Active recall
              </span>
              <span>
                <Icon name="brain" size={24} />
                AI-powered practice
              </span>
              <span>
                <Icon name="graduation-cap" size={24} />
                BS Pharmacy study mode
              </span>
              <span>
                <Icon name="check" size={24} />
                PhLE board exam mode
              </span>
              <span>
                <Icon name="bar-chart" size={24} />
                Progress tracking
              </span>
            </div>
          </div>
        </section>
        <section
          className="public-section public-wrap"
          id="how-it-works"
          aria-labelledby="method-title"
        >
          <div className="public-section-heading">
            <span className="public-section-label">
              Upload, practice, review
            </span>
            <h2 id="method-title">
              Turn your study materials into practice.
            </h2>
            <p>
              Organize your materials, practice topics, and track your progress.
            </p>
          </div>
          <div className="public-steps">
            {(
              [
                {
                  icon: 'upload',
                  title: 'Bring what you’re learning',
                  copy: 'Upload your lecture notes, handouts, or reviewers. Keep your study materials organized by subject.',
                  note: 'Your materials, all together',
                },
                {
                  icon: 'brain',
                  title: 'Practice with flashcards and questions',
                  copy: 'Turn your materials into flashcards and questions. Review explanations as you study each topic.',
                  note: 'Review answer explanations',
                },
                {
                  icon: 'bar-chart',
                  title: 'Know what to study next',
                  copy: 'See your progress and revisit tricky topics as you study.',
                  note: 'Revisit topics you find difficult',
                },
              ] as const
            ).map(({ icon, title, copy, note }, index) => (
              <article className="public-step" key={title}>
                <div
                  className={`public-step-art public-step-art--${index + 1}`}
                >
                  <Icon name={icon} size={35} strokeWidth={1.6} />
                  <span>{index + 1}</span>
                </div>
                <h3>{title}</h3>
                <p>{copy}</p>
                <span className="public-step-note">
                  <Icon name="check" size={14} />
                  {note}
                </span>
              </article>
            ))}
          </div>
        </section>
        <section
          className="public-study-section"
          id="study-mode"
          aria-labelledby="subjects-title"
        >
          <div className="public-wrap public-section">
            <div className="public-subject-heading">
              <div>
                <span className="public-section-label">Study mode</span>
                <h2 id="subjects-title">
                  Keep your coursework in one place.
                </h2>
              </div>
              <p>
                Add your course subjects and study materials. Turn lecture
                notes and reviewers into flashcards and practice questions.
              </p>
            </div>
            <div className="public-track-band" aria-label="Coursework subjects">
              {PHARMACY_PROGRAM.subjects.map((subject) => (
                <span className="public-track-pill" key={subject}>
                  {subject}
                </span>
              ))}
            </div>
            <div className="public-mode-callout">
              <span>
                <Icon name="graduation-cap" size={21} /> Still working through your BS
                Pharmacy courses?
              </span>
              <Link to={registerHref}>
                Explore Study mode <Icon name="arrow-right" size={16} />
              </Link>
            </div>
          </div>
        </section>
        <section
          className="public-board-section"
          id="board-exam-mode"
          aria-labelledby="board-title"
        >
          <div className="public-wrap public-section">
            <div className="public-subject-heading">
              <div>
                <span className="public-section-label">Board Exam mode</span>
                <h2 id="board-title">
                  Prepare across all six PhLE modules.
                </h2>
              </div>
              <p>
                Review the PRC-weighted pharmacy modules, practice what you
                know, and use timed mock exams to check your readiness.
              </p>
            </div>
            <div className="public-track-band" aria-label="PhLE modules and weights">
              {PHARMACY_PROGRAM.subjectDetails.map((module) => (
                <span className="public-track-pill" key={module.moduleCode}>
                  {module.name} <b>{module.weightPercent}%</b>
                </span>
              ))}
            </div>
            <div className="public-board-modules">
              {PHARMACY_PROGRAM.subjectDetails.map((module) => (
                <article className="public-board-module" key={module.moduleCode}>
                  <span>{module.moduleCode}</span>
                  <h3>{module.name}</h3>
                  <strong>{module.weightPercent}%</strong>
                </article>
              ))}
            </div>
            <div className="public-mode-callout">
              <span>
                <Icon name="book-open" size={20} /> Six modules. One workspace. Your progress
                stays with your account.
              </span>
              <Link to={registerHref}>
                Explore Board Exam mode <Icon name="arrow-right" size={16} />
              </Link>
            </div>
          </div>
        </section>
        <section
          className="public-readiness"
          aria-labelledby="readiness-title"
        >
          <div className="public-wrap public-section">
            <div className="public-readiness-grid">
              <div className="public-readiness-copy">
                <span className="public-section-label">Progress you can see</span>
                <h2 id="readiness-title">
                  Know exactly where you stand.
                </h2>
                <p>
                  Every session feeds a clear picture of your readiness — the
                  modules you own, the ones that need another pass, and the mock
                  exam score you’re working toward.
                </p>
                <ul className="public-readiness-points">
                  <li>
                    <Icon name="check" size={17} /> Module-by-module progress
                    weighted to the PhLE table of specifications
                  </li>
                  <li>
                    <Icon name="check" size={17} /> Missed questions return as
                    reviews until they stick
                  </li>
                  <li>
                    <Icon name="check" size={17} /> Timed mock exams that mirror
                    the real licensure format
                  </li>
                </ul>
                <Link
                  to={registerHref}
                  className="public-button public-button--outline"
                >
                  Start tracking your progress{' '}
                  <Icon name="arrow-right" size={17} />
                </Link>
              </div>
              <div
                className="public-readiness-card"
                aria-label="Example readiness snapshot"
              >
                <div className="public-readiness-card-head">
                  <strong>PhLE readiness</strong>
                  <span className="public-readiness-badge">
                    <Icon name="check" size={12} /> Sample snapshot
                  </span>
                </div>
                {readinessRows.map((row) => (
                  <div className="public-readiness-row" key={row.label}>
                    <span>{row.label}</span>
                    <b>{row.value}</b>
                  </div>
                ))}
                <div className="public-readiness-foot">
                  <span>Pass mark</span>
                  <strong>75% · no module below 50%</strong>
                </div>
              </div>
            </div>
          </div>
        </section>
        <section
          id="meet-dr-hoot"
          className="public-tutor public-wrap public-section"
          aria-labelledby="tutor-title"
        >
          <div className="public-tutor-art">
            <span className="public-tutor-orbit" />
            <span className="public-tutor-bubble">
              Ask Dr. Hoot to explain a concept. <Icon name="sparkles" size={17} />
            </span>
            <TtsMascot size={255} variant="square" label="Dr. Hoot, Pharmora’s friendly owl tutor" />
            <span className="public-audio-chip">
              <Icon name="volume-2" size={24} />
              <span>Listen to an explanation aloud.</span>
            </span>
          </div>
          <div className="public-tutor-copy">
            <span className="public-section-label">
              <Icon name="sparkles" size={16} /> AI study companion
            </span>
            <h2 id="tutor-title">
              Get help with a difficult topic.
            </h2>
            <p>
              Meet Dr. Hoot, your AI study companion. Ask for a simpler explanation,
              work through a practice question, or listen to a concept out loud.
            </p>
            <ul>
              <li>
                <Icon name="check" size={17} /> Ask for a simpler explanation
              </li>
              <li>
                <Icon name="check" size={17} /> Help grounded in your study materials
              </li>
              <li>
                <Icon name="check" size={17} /> Listen to explanations aloud
              </li>
            </ul>
            <Link
              to={registerHref}
              className="public-button public-button--outline"
            >
              Study with Dr. Hoot <Icon name="arrow-right" size={17} />
            </Link>
            <small>
              AI supports your learning. Always verify clinical information.
            </small>
          </div>
        </section>
        <section className="public-faq-section">
          <div className="public-wrap public-faq">
            <div>
              <span className="public-section-label">
                Frequently asked questions
              </span>
              <h2>About Pharmora</h2>
              <p>One account, two modes, and study tools for pharmacy.</p>
            </div>
            <div className="public-faq-list">
              {faqs.map((faq) => (
                <details key={faq.question}>
                  <summary>
                    {faq.question}
                    <Icon name="chevron-down" size={19} />
                  </summary>
                  <p>{faq.answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
        <section className="public-final-cta public-wrap">
          <span className="public-pill">
            <Icon name="graduation-cap" size={16} /> Study mode + Board Exam mode
          </span>
          <h2>One account for every stage.</h2>
          <p>
            Study your coursework now, then switch to PhLE preparation when
            you’re ready.
          </p>
          <Link to={registerHref} className="public-button">
            {user ? 'Back to my workspace' : 'Create one account'}
            <Icon name="arrow-right" size={18} />
          </Link>
          <span className="public-cta-footnote">
            Switch between Study mode and Board Exam mode anytime.
          </span>
        </section>
      </main>
      <footer className="public-footer">
        <div className="public-wrap">
          <div className="public-footer-top">
            <div>
              <Brand subtitle="BS PHARMACY · PhLE" />
              <p>
                One account for BS Pharmacy study and PhLE review.
              </p>
            </div>
            <nav aria-label="Footer navigation">
              <a href="#how-it-works">How it works</a>
              <a href="#study-mode">Study mode</a>
              <a href="#board-exam-mode">Board Exam mode</a>
              <a href="#meet-dr-hoot">Meet Dr. Hoot</a>
              <Link to="/login">Log in</Link>
              <Link to={registerHref}>{user ? 'My workspace' : 'Create account'}</Link>
            </nav>
          </div>
          <div className="public-footer-bottom">
            <span>© {new Date().getFullYear()} Pharmora AI</span>
            <span>Made for BS Pharmacy students and PhLE reviewees.</span>
          </div>
        </div>
      </footer>
    </div>
  )
}
