import { describe, expect, it, vi } from 'vitest'
import { RunnerRewards, runnerQuestionKey, type RunnerRewardState } from '../src/lib/runnerRewards'
import builtins from '../src/data/rxRunnerQuestions.json'
import { randomUUID } from 'node:crypto'

const runId = randomUUID()
const itemId = randomUUID()
const question = { q: 'Saved question', options: ['Right', 'Wrong A', 'Wrong B'], practiceItemId: itemId }
const response = (total: number, streak = 1, bonus = 0) => ({ data: [{ total_points: total, total_bonus_points: bonus, streak }], error: null })

function client(failAnswer = false) {
  const states: RunnerRewardState[] = []
  const rpc = vi.fn(async (name: string, _args: Record<string, unknown>) => {
    if (name === 'start_rx_runner_run') return { data: runId, error: null }
    if (name === 'finish_rx_runner_run') return { data: null, error: null }
    return failAnswer ? { data: null, error: { message: 'Network failed' } } : response(10)
  })
  const rewards = new RunnerRewards(rpc, [question], state => states.push(state))
  return { rewards, states, rpc }
}

describe('Rx Runner reward submission', () => {
  it('recognizes saved questions and unchanged legacy built-ins, not invented questions', () => {
    expect(runnerQuestionKey(question)).toBe(`practice:${itemId}`)
    const { rewardKey, ...legacy } = builtins[0]
    expect(runnerQuestionKey(legacy)).toBe(rewardKey)
    expect(runnerQuestionKey({ ...legacy, q: 'Edited question' })).toBeNull()
    expect(runnerQuestionKey({ ...legacy, options: ['New', 'Options', 'Here'] })).toBeNull()
  })

  it('submits shuffled lane text and shows only server-confirmed leaderboard totals', async () => {
    const { rewards, states, rpc } = client()
    const submitted = rewards.record(question, ['Wrong A', 'Right', 'Wrong B'], 1)
    expect(states.at(-1)?.total).toBe(0)
    await submitted
    const args = rpc.mock.calls.find(call => call[0] === 'record_rx_runner_answer')![1]
    expect(args.p_selected).toBe(1)
    expect(args.p_options).toEqual(['Wrong A', 'Right', 'Wrong B'])
    expect(args.p_question_key).toBe(`practice:${itemId}`)
    expect(args).not.toHaveProperty('points')
    expect(args).not.toHaveProperty('streak')
    expect(states.at(-1)?.total).toBe(10)
    await rewards.finish()
    expect(states.at(-1)?.status).toBe('saved')
  })

  it('serializes answers in gate order and finishes after all pending awards', async () => {
    const { rewards, rpc } = client()
    const first = rewards.record(question, question.options, 0)
    const second = rewards.record(question, question.options, 1)
    await rewards.finish()
    await Promise.all([first, second])
    expect(rpc.mock.calls.map(call => call[0])).toEqual(['start_rx_runner_run', 'record_rx_runner_answer', 'record_rx_runner_answer', 'finish_rx_runner_run'])
    const before = rpc.mock.calls.length
    await rewards.record(question, question.options, 0)
    await rewards.finish()
    expect(rpc.mock.calls).toHaveLength(before)
  })

  it('retries a lost answer response using the identical event ID', async () => {
    let attempts = 0
    const rpc = vi.fn(async (name: string, _args: Record<string, unknown>) => {
      if (name === 'start_rx_runner_run') return { data: runId, error: null }
      if (++attempts === 1) throw new Error('Response was lost after commit')
      return response(10)
    })
    const states: RunnerRewardState[] = []
    const rewards = new RunnerRewards(rpc, [question], state => states.push(state))
    await rewards.record(question, question.options, 0)
    const submissions = rpc.mock.calls.filter(call => call[0] === 'record_rx_runner_answer')
    expect(submissions).toHaveLength(2)
    expect(submissions[0][1]).toEqual(submissions[1][1])
    expect(states.at(-1)?.total).toBe(10)
  })

  it('reports failures without predicting rewards or pretending they were saved', async () => {
    const { rewards, states } = client(true)
    await rewards.record(question, question.options, 0)
    await rewards.finish()
    expect(states.at(-1)).toMatchObject({ status: 'unavailable', total: 0, error: 'Network failed' })
  })

  it('keeps arcade play independent when the rewards migration is not installed', async () => {
    const rpc = vi.fn(async () => ({ data: null, error: { message: 'Function not found in schema cache' } }))
    const states: RunnerRewardState[] = []
    const rewards = new RunnerRewards(rpc, [question], state => states.push(state))
    await expect(rewards.record(question, question.options, 0)).resolves.toBeUndefined()
    expect(states.at(-1)?.status).toBe('unavailable')
    expect(rpc).toHaveBeenCalledTimes(2)
  })

  it('waits for the previous run to finish before starting a new server session', async () => {
    let release!: () => void
    const prior = new Promise<void>(resolve => { release = resolve })
    const rpc = vi.fn(async () => ({ data: runId, error: null }))
    const rewards = new RunnerRewards(rpc, [question], () => {}, prior)
    await Promise.resolve()
    expect(rpc).not.toHaveBeenCalled()
    release()
    await rewards.finish()
    expect(rpc.mock.calls).toHaveLength(2)
  })
})
