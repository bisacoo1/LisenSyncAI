import builtins from '@/data/rxRunnerQuestions.json'

export type RewardQuestion = { q: string; options: string[]; practiceItemId?: string; rewardKey?: string }
export type RunnerRewardState = {
  status: 'connecting' | 'ready' | 'saving' | 'saved' | 'unavailable'
  total: number
  bonus: number
  streak: number
  error: string | null
}
type Rpc = (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function runnerQuestionKey(question: RewardQuestion): string | null {
  if (question.practiceItemId && uuidPattern.test(question.practiceItemId)) return `practice:${question.practiceItemId}`
  // Also recognize unchanged built-ins in older browser-saved decks without IDs.
  const builtin = builtins.find(candidate => candidate.q === question.q
    && candidate.options.length === question.options.length
    && candidate.options.every(option => question.options.includes(option)))
  return builtin?.rewardKey || null
}

/** One instance per run. Never predicts points from local arcade results. */
export class RunnerRewards {
  private state: RunnerRewardState = { status: 'connecting', total: 0, bonus: 0, streak: 0, error: null }
  private tail: Promise<void>
  private runId: string | null = null
  private sealed = false
  private pending = 0

  constructor(private rpc: Rpc, questions: RewardQuestion[], private onChange: (state: RunnerRewardState) => void, waitFor?: Promise<void>) {
    this.emit()
    const ids = [...new Set(questions.map(question => question.practiceItemId).filter((id): id is string => Boolean(id && uuidPattern.test(id))))].slice(0, 500)
    this.tail = Promise.resolve(waitFor).then(async () => {
      try {
        const data = await this.call('start_rx_runner_run', { p_practice_item_ids: ids, p_include_builtin: true })
        if (typeof data !== 'string' || !uuidPattern.test(data)) throw new Error('Could not create a leaderboard session.')
        this.runId = data
        this.state.status = this.pending || this.sealed ? 'saving' : 'ready'
        this.emit()
      } catch (error) { this.fail(error) }
    })
  }

  private emit() { this.onChange({ ...this.state }) }
  private fail(error: unknown) {
    this.state.status = 'unavailable'
    this.state.error = error instanceof Error ? error.message : 'Could not save runner rewards.'
    this.emit()
  }
  private async call(name: string, args: Record<string, unknown>): Promise<unknown> {
    // A lost response may already have committed. Retry the identical event ID;
    // the database returns its prior award instead of issuing another one.
    let failure: unknown
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const result = await this.rpc(name, args)
        if (result.error) throw new Error(result.error.message)
        return result.data
      } catch (error) { failure = error }
    }
    throw failure
  }

  record(question: RewardQuestion, displayedOptions: string[], selectedLane: number): Promise<void> {
    if (this.sealed) return this.tail
    const args = {
      p_event_id: crypto.randomUUID(), p_question_key: runnerQuestionKey(question),
      p_stem: question.q, p_options: [...displayedOptions], p_selected: selectedLane,
    }
    this.pending++
    if (this.state.status !== 'unavailable') this.state.status = 'saving'
    this.emit()
    this.tail = this.tail.then(async () => {
      try {
        if (!this.runId || this.state.status === 'unavailable') return
        const data = await this.call('record_rx_runner_answer', { ...args, p_run_id: this.runId })
        const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null
        if (!row || !['total_points', 'total_bonus_points', 'streak'].every(key => Number.isSafeInteger(row[key]) && Number(row[key]) >= 0)) {
          throw new Error('Leaderboard answer confirmation was incomplete.')
        }
        this.state.total = Number(row.total_points)
        this.state.bonus = Number(row.total_bonus_points)
        this.state.streak = Number(row.streak)
      } catch (error) { this.fail(error) }
      finally {
        this.pending--
        if (this.state.status !== 'unavailable') this.state.status = this.pending || this.sealed ? 'saving' : 'ready'
        this.emit()
      }
    })
    return this.tail
  }

  finish(): Promise<void> {
    if (this.sealed) return this.tail
    this.sealed = true
    if (this.state.status !== 'unavailable') this.state.status = 'saving'
    this.emit()
    this.tail = this.tail.then(async () => {
      try {
        if (!this.runId || this.state.status === 'unavailable') return
        await this.call('finish_rx_runner_run', { p_run_id: this.runId })
        this.state.status = 'saved'
        this.emit()
      } catch (error) { this.fail(error) }
    })
    return this.tail
  }
}
