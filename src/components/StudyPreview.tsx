import { useState } from 'react'
import { Icon } from '@/components/ui'

/** A local, interactive example. It never reads or writes a student's study progress. */
export function StudyPreview() {
  const [answer, setAnswer] = useState<number | null>(null)
  const options = [
    'Inhibits bacterial cell wall synthesis',
    'Blocks bacterial protein synthesis',
    'Inhibits bacterial DNA replication',
  ]
  return (
    <div
      className="study-preview"
      aria-label="Interactive Pharmora workspace preview"
    >
      <div className="preview-chrome">
        <span className="preview-dots">
          <i />
          <i />
          <i />
        </span>
        <span>My Pharmora workspace</span>
        <span className="preview-example">Example preview</span>
      </div>
      <div className="preview-body">
        <div className="preview-sidebar" aria-hidden="true">
          <span className="preview-mini-logo">
            <Icon name="book-open" size={19} />
          </span>
          <span className="active">
            <Icon name="dashboard" size={18} />
          </span>
          <span>
            <Icon name="reviewer" size={18} />
          </span>
          <span>
            <Icon name="book-open" size={18} />
          </span>
          <span>
            <Icon name="target" size={18} />
          </span>
          <span>
            <Icon name="trophy" size={18} />
          </span>
          <span className="preview-user">Y</span>
        </div>
        <div className="preview-content">
          <div className="preview-welcome">
            <div>
              <span>Study workspace</span>
              <h3>Choose a topic to review.</h3>
            </div>
            <span className="preview-streak">
              <Icon name="flame" size={15} /> 3 days
            </span>
          </div>
          <div className="preview-plan">
            <span className="preview-plan-icon">
              <Icon name="target" size={21} />
            </span>
            <div>
              <strong>
                Study mode progress
              </strong>
              <span>Study your subjects at your pace.</span>
            </div>
            <span className="preview-ring">
              75<small>%</small>
            </span>
          </div>
          <div className="preview-section-title">
            <strong>Practice a question</strong>
            <span>Quick practice</span>
          </div>
          <div className="preview-question">
            <div className="preview-question-meta">
              <span>
                <Icon name="sparkles" size={12} /> Pharmacology
              </span>
              <span>Sample question</span>
            </div>
            <h4>What is the primary mechanism of action of amoxicillin?</h4>
            <div className="preview-options">
              {options.map((option, index) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setAnswer(index)}
                  aria-pressed={answer === index}
                  className={
                    answer !== null && index === 0
                      ? 'is-correct'
                      : answer === index
                        ? 'is-incorrect'
                        : ''
                  }
                >
                  <span>
                    {answer !== null && index === 0 ? (
                      <Icon name="check" size={13} />
                    ) : (
                      String.fromCharCode(65 + index)
                    )}
                  </span>
                  {option}
                </button>
              ))}
            </div>
            <div className="preview-feedback" aria-live="polite">
              {answer === null ? (
                <span>Choose an answer to see the explanation.</span>
              ) : (
                <span>
                  {answer === 0 ? 'That’s right!' : 'Not quite.'} Amoxicillin
                  inhibits bacterial cell wall synthesis.
                </span>
              )}
              {answer !== null && (
                <button type="button" onClick={() => setAnswer(null)}>
                  Reset <Icon name="chevron-right" size={12} />
                </button>
              )}
            </div>
          </div>
          <div className="preview-bottom">
            <span>
              <Icon name="check" size={13} /> Review the explanation.
            </span>
            <span>
              Keep going <Icon name="chevron-right" size={12} />
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
