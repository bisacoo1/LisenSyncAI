import { useMemo, useState } from 'react'
import { Badge, Button, Card, CardContent, Icon } from '@/components/ui'
import type { OfflineReviewer } from '@/lib/offline'
import { getOfflineStudyContent, gradeOfflineAnswer, offlineAnswerText, OFFLINE_STUDY_MODES, type OfflineStudyMode } from '@/lib/offlineStudy'
import type { CalculationAnswer, CalculationQuestion, DiagnosisQuestion, McqQuestion, McqAnswer, PracticeItem, SequenceQuestion } from '@/types'
import './OfflineStudySession.css'

type Result = 'correct' | 'incorrect' | 'skipped' | 'again' | 'hard' | 'good' | 'easy'

function Question({ item, onFinish }: { item: PracticeItem; onFinish: (result: Result) => void }) {
  const [selected, setSelected] = useState<number | undefined>()
  const [text, setText] = useState('')
  const [order, setOrder] = useState(() => item.type === 'sequence' ? [...(item.question as SequenceQuestion).items] : [])
  const [feedback, setFeedback] = useState<boolean | null>(null)
  const q = item.question as DiagnosisQuestion & McqQuestion
  const checked = feedback !== null
  const prompt = q.prompt || q.stem

  function move(index: number, delta: number) {
    setOrder(previous => {
      const next = [...previous]
      ;[next[index], next[index + delta]] = [next[index + delta], next[index]]
      return next
    })
  }

  return <>
    {q.scenario && <div className="practice-content-block"><div className="practice-field-label">Context</div><p className="practice-context">{q.scenario}</p></div>}
    <h3 className="practice-prompt">{prompt}</h3>
    {item.type === 'mcq' ? (
      <fieldset className="practice-answer-fieldset">
        <legend className="practice-visually-hidden">Choose the best answer</legend>
        <div className="practice-answer-options">
          {q.options.map((option, index) => {
            const correct = index === (item.answer as McqAnswer).correctIndex
            const state = checked ? correct ? 'correct' : selected === index ? 'incorrect' : 'dimmed' : selected === index ? 'selected' : 'default'
            return <label key={index} className="practice-answer-option" data-state={state}>
              <input type="radio" name={`offline-${item.id}`} checked={selected === index} disabled={checked} onChange={() => setSelected(index)} />
              <span className="practice-answer-letter">{String.fromCharCode(65 + index)}</span>
              <span className="practice-answer-copy">{option}</span>
            </label>
          })}
        </div>
      </fieldset>
    ) : item.type === 'sequence' ? (
      <ol className="offline-study-sequence" aria-label="Arrange the steps">
        {order.map((step, index) => <li key={`${step}-${index}`}>
          <span>{step}</span>
          <Button variant="ghost" size="icon" leftIcon="chevron-up" aria-label={`Move step ${index + 1} up`} disabled={checked || index === 0} onClick={() => move(index, -1)} />
          <Button variant="ghost" size="icon" leftIcon="chevron-down" aria-label={`Move step ${index + 1} down`} disabled={checked || index === order.length - 1} onClick={() => move(index, 1)} />
        </li>)}
      </ol>
    ) : (
      <div className="practice-content-block">
        {item.type === 'calculation' && <p>Answer in {(item.question as CalculationQuestion).resultUnit}, rounded to {(item.answer as CalculationAnswer).precision} decimal places.</p>}
        <label className="practice-field-label" htmlFor="offline-study-answer">{item.type === 'enumeration' ? 'Your answers (one per line)' : 'Your answer'}</label>
        {item.type === 'enumeration' ? (
          <textarea id="offline-study-answer" className="practice-answer-input" rows={5} value={text} disabled={checked} onChange={event => setText(event.target.value)} />
        ) : (
          <input id="offline-study-answer" className="practice-answer-input" type="text" inputMode={item.type === 'calculation' ? 'decimal' : 'text'} value={text} disabled={checked} onChange={event => setText(event.target.value)} placeholder={item.type === 'calculation' ? 'Enter a numeric answer' : 'Recall the answer from memory'} />
        )}
      </div>
    )}
    {item.hint && !checked && <details className="offline-study-hint"><summary>Show saved hint</summary><p>{item.hint}</p></details>}
    {!checked ? <div className="practice-submit-actions">
      <Button variant="primary" onClick={() => setFeedback(gradeOfflineAnswer(item, { selected, text, order }))}
        disabled={item.type === 'mcq' ? selected === undefined : item.type === 'sequence' ? false : !text.trim() || (item.type === 'calculation' && !Number.isFinite(Number(text)))}>Check answer</Button>
      <Button variant="outline" onClick={() => onFinish('skipped')}>Skip question</Button>
    </div> : <>
      <div className="practice-feedback" data-correct={feedback} role="status">
        <Icon name={feedback ? 'check-circle' : 'x-circle'} size={22} />
        <div className="practice-feedback-copy">
          <strong className="practice-feedback-title">{feedback ? 'Correct.' : 'Incorrect.'}</strong>
          <p><strong>Expected answer:</strong> {offlineAnswerText(item)}</p>
          {item.type === 'calculation' && <p><strong>Formula:</strong> {String((item.question as Record<string, unknown>).formula)}</p>}
          {item.rationale && <p><strong>Rationale:</strong> {item.rationale}</p>}
        </div>
      </div>
      {Boolean(item.source_citations?.length) && <details className="offline-study-hint">
        <summary>View downloaded source passages</summary>
        {item.source_citations?.map((citation, index) => <figure key={index}><figcaption>{citation.label}</figcaption><blockquote>{citation.quote}</blockquote></figure>)}
        <p>These passages were saved with this question. They do not independently verify the answer.</p>
      </details>}
      <div className="practice-submit-actions"><Button variant="primary" rightIcon="chevron-right" onClick={() => onFinish(feedback ? 'correct' : 'incorrect')}>Next question</Button></div>
    </>}
  </>
}

export default function OfflineStudySession({ reviewer, mode, onExit }: { reviewer: OfflineReviewer; mode: OfflineStudyMode; onExit: () => void }) {
  const content = useMemo(() => getOfflineStudyContent(reviewer), [reviewer])
  const allQuestions = useMemo(() => content.items.filter(item => item.type === mode), [content, mode])
  const [questions, setQuestions] = useState(allQuestions)
  const [index, setIndex] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const [results, setResults] = useState<Result[]>([])
  const [round, setRound] = useState(0)
  const isCards = mode === 'flashcards'
  const count = isCards ? content.cards.length : questions.length
  const card = content.cards[index]
  const item = questions[index]
  const complete = index >= count
  const modeLabel = OFFLINE_STUDY_MODES.find(option => option.type === mode)?.title || 'Practice'
  const correct = results.filter(result => result === 'correct').length
  const skipped = results.filter(result => result === 'skipped').length
  const recalled = results.filter(result => result === 'good' || result === 'easy').length
  const missed = questions.filter((_, itemIndex) => results[itemIndex] === 'incorrect' || results[itemIndex] === 'skipped')

  function finish(result: Result) {
    setResults(previous => [...previous, result])
    setIndex(previous => previous + 1)
    setRevealed(false)
  }
  function restart(onlyMissed = false) {
    setQuestions(onlyMissed ? missed : allQuestions)
    setIndex(0)
    setResults([])
    setRevealed(false)
    setRound(previous => previous + 1)
  }

  return <section className="offline-study-session practice-page" aria-label={`${modeLabel} offline session`}>
    <div className="offline-reader-backrow"><Button variant="ghost" leftIcon="arrow-left" onClick={onExit}>Back to study modes</Button></div>
    {!complete && <section className="practice-session-progress" aria-label="Offline session progress">
      <div className="practice-session-progress-copy"><span>{modeLabel}</span><span>{isCards ? 'Card' : 'Question'} {index + 1} of {count}</span></div>
      <div className="practice-progress-track" role="progressbar" aria-label="Session completed" aria-valuemin={0} aria-valuemax={count} aria-valuenow={index}>
        <span style={{ width: `${count ? index / count * 100 : 0}%` }} />
      </div>
    </section>}
    <Card variant="elevated" className="practice-question-card"><CardContent className={complete ? 'practice-session-complete' : 'practice-question-content'}>
      {complete ? <div className="offline-study-summary" aria-live="polite">
        <Icon name="check-circle" size={40} />
        <h2>Session complete</h2>
        <p>{isCards ? `${recalled} of ${count} cards recalled confidently.` : `${correct} of ${count} correct · ${count ? Math.round(correct / count * 100) : 0}% accuracy`}</p>
        {isCards && <p>{results.filter(result => result === 'again').length} forgot · {results.filter(result => result === 'hard').length} struggled · {results.filter(result => result === 'good').length} recalled · {results.filter(result => result === 'easy').length} instant</p>}
        <p>{skipped} skipped. Results are for this session only; nothing is synced to your account.</p>
        <div className="practice-submit-actions">
          <Button variant="primary" leftIcon="refresh-cw" onClick={() => restart()}>Study again</Button>
          {!isCards && missed.length > 0 && <Button variant="outline" onClick={() => restart(true)}>Review missed questions</Button>}
          <Button variant="secondary" onClick={onExit}>Choose another mode</Button>
        </div>
      </div> : <>
        <div className="practice-question-meta"><Badge variant="primary">{reviewer.subject}</Badge><Badge variant="default">Downloaded · {modeLabel}</Badge></div>
        {isCards && card ? <>
          <div className={`practice-flashcard${revealed ? ' is-revealed' : ''}`}>
            <Icon name={revealed ? 'sparkles' : 'help-circle'} size={30} />
            <div className="practice-flashcard-label">{revealed ? 'Answer' : 'Question'}</div>
            <p className="practice-flashcard-text">{revealed ? card.back : card.front}</p>
            {!revealed && <p className="practice-flashcard-hint">Answer from memory before showing the answer.</p>}
          </div>
          <div className="practice-answer-actions">
            <Button variant="secondary" size="lg" onClick={() => setRevealed(value => !value)}>{revealed ? 'Show Question' : 'Show Answer'}</Button>
            {!revealed && <Button variant="outline" onClick={() => finish('skipped')}>Skip card</Button>}
          </div>
          {card.hint && <details className="offline-study-hint"><summary>Show saved hint</summary><p>{card.hint}</p></details>}
          {revealed && <div className="practice-rating-group"><p className="practice-rating-hint">How well did you remember the answer?</p><div className="practice-rating-actions">
            <Button variant="secondary" className="practice-rating-option--forgot" onClick={() => finish('again')}>Forgot</Button>
            <Button variant="secondary" className="practice-rating-option--struggled" onClick={() => finish('hard')}>Struggled</Button>
            <Button variant="secondary" className="practice-rating-option--recalled" onClick={() => finish('good')}>Recalled</Button>
            <Button variant="primary" className="practice-rating-option--instant" onClick={() => finish('easy')}>Instant</Button>
          </div></div>}
        </> : item && <Question key={`${round}-${index}-${item.id}`} item={item} onFinish={finish} />}
      </>}
    </CardContent></Card>
  </section>
}
