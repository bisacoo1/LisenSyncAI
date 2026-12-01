import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import builtins from '../src/data/rxRunnerQuestions.json'

let db: PGlite
const user = randomUUID()
const other = randomUUID()
const ids = Array.from({ length: 7 }, () => randomUUID())
const migration = readFileSync('supabase/migrations/202612010002_rx_runner_leaderboard.sql', 'utf8')

async function asOwner(sql: string) {
  await db.exec('reset role')
  try { return await db.query(sql) } finally { await db.exec('set role authenticated') }
}
async function start(builtin = true, itemIds = ids.slice(0, 6)) {
  const result = await db.query<{ id: string }>('select public.start_rx_runner_run($1::uuid[], $2) as id', [itemIds, builtin])
  return result.rows[0].id
}
async function answer(run: string, key: string | null = `practice:${ids[0]}`, selected = 2, event = randomUUID(), options: unknown = ['Wrong A', 'Wrong B', 'Correct'], stem = 'Saved question') {
  const result = await db.query<Record<string, any>>('select * from public.record_rx_runner_answer($1::uuid, $2::uuid, $3, $4, $5::jsonb, $6)', [run, event, key, stem, JSON.stringify(options), selected])
  return result.rows[0]
}
async function total() {
  const result = await asOwner(`select coalesce(sum(points), 0)::integer as total from public.leaderboard_points where user_id = '${user}'`)
  return result.rows[0].total
}

beforeAll(async () => {
  db = new PGlite()
  const original = readFileSync('supabase/migrations/202611240001_leaderboard_points.sql', 'utf8')
  const ledger = original.match(/create table if not exists public.leaderboard_points \([\s\S]*?\n\);/)![0]
  await db.exec(`
    create role anon; create role authenticated; create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated;
    create table public.profiles(id uuid primary key, full_name text, avatar_id text, avatar_path text, avatar_border text, level integer default 1);
    create table public.practice_sessions(id uuid primary key);
    create table public.practice_items(id uuid primary key, user_id uuid references public.profiles(id), type text, question jsonb, answer jsonb);
    ${ledger}
    insert into public.profiles(id) values ('${user}'), ('${other}');
  `)
  await db.exec(migration)
  const leaderboard = original.match(/create or replace function public.get_leaderboard\(p_period text\)[\s\S]*?\n\$\$;/)![0]
  await db.exec(leaderboard)
}, 30000)

afterAll(async () => { await db?.close() })
beforeEach(async () => {
  await db.exec('reset role; truncate public.rx_runner_runs cascade; delete from public.leaderboard_points; delete from public.practice_items;')
  for (const [index, id] of ids.entries()) {
    await db.query('insert into public.practice_items values ($1, $2, $3, $4::jsonb, $5::jsonb)', [
      id, index === 6 ? other : user, 'mcq', JSON.stringify({ stem: 'Saved question', options: ['Wrong A', 'Wrong B', 'Correct', 'Wrong C'] }), JSON.stringify({ correctIndex: 2 }),
    ])
  }
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user])
  await db.exec('set role authenticated')
})

describe('server-validated Rx Runner leaderboard rewards', () => {
  it('awards 10 per correct answer and 5 on every third consecutive eligible answer', async () => {
    const run = await start()
    for (let i = 0; i < 6; i++) {
      const result = await answer(run, `practice:${ids[i]}`)
      expect(result.answer_points).toBe(10)
      expect(result.bonus_points).toBe((i + 1) % 3 === 0 ? 5 : 0)
      expect(result.streak).toBe(i + 1)
    }
    expect(await total()).toBe(70)
  })

  it('grades the shuffled lane text, not a client-reordered answer index', async () => {
    const run = await start()
    expect((await answer(run, `practice:${ids[0]}`, 0, randomUUID(), ['Correct', 'Wrong B', 'Wrong A'])).is_correct).toBe(true)
    expect((await answer(run, `practice:${ids[1]}`, 0)).is_correct).toBe(false)
    expect(await total()).toBe(10)
  })

  it('resets the rewarded streak on a wrong answer', async () => {
    const run = await start()
    await answer(run, `practice:${ids[0]}`)
    await answer(run, `practice:${ids[1]}`)
    const wrong = await answer(run, `practice:${ids[2]}`, 0)
    expect(wrong.streak).toBe(0)
    expect(wrong.answer_points).toBe(0)
    expect((await answer(run, `practice:${ids[3]}`)).bonus_points).toBe(0)
    expect(await total()).toBe(30)
  })

  it('returns the same award on duplicate event retries without adding ledger rows', async () => {
    const run = await start()
    const event = randomUUID()
    const first = await answer(run, undefined, 2, event)
    expect(await answer(run, undefined, 2, event)).toEqual(first)
    expect(await total()).toBe(10)
    await db.query('select public.finish_rx_runner_run($1)', [run])
    expect((await answer(run, undefined, 2, event)).total_points).toBe(10)
  })

  it('does not reward a repeated question, even with a new event or an earlier wrong answer', async () => {
    const run = await start()
    await answer(run)
    const repeated = await answer(run)
    expect(repeated.eligible).toBe(false)
    expect(repeated.streak).toBe(0)
    expect(await total()).toBe(10)
    await answer(run, `practice:${ids[1]}`, 0)
    expect((await answer(run, `practice:${ids[1]}`)).answer_points).toBe(0)
  })

  it('rejects changed stems, invented/duplicate lane options, and questions missing the correct option', async () => {
    const run = await start()
    for (const [options, stem] of [
      [['Wrong A', 'Wrong B', 'Correct'], 'Edited locally'],
      [['Wrong A', 'Wrong B', 'Invented option'], 'Saved question'],
      [['Correct', 'Correct', 'Wrong A'], 'Saved question'],
      [['Wrong A', 'Wrong B', 'Wrong C'], 'Saved question'],
    ] as const) {
      const result = await answer(run, undefined, 2, randomUUID(), options, stem)
      expect(result.eligible).toBe(false)
      expect(result.answer_points).toBe(0)
    }
    expect(await total()).toBe(0)
  })

  it('lets custom questions play without points and breaks reward streaks', async () => {
    const run = await start()
    await answer(run)
    const custom = await answer(run, null)
    expect(custom.eligible).toBe(false)
    expect(custom.streak).toBe(0)
    expect(await total()).toBe(10)
  })

  it('validates the built-in bank on the server', async () => {
    const run = await start(true, [])
    const q = builtins[0]
    const result = await answer(run, q.rewardKey, q.answer, randomUUID(), q.options, q.q)
    expect(result.eligible).toBe(true)
    expect(result.answer_points).toBe(10)
    expect(await total()).toBe(10)
  })

  it('seeds every built-in exactly as it is displayed in the game', async () => {
    const result = await asOwner('select key, question from public.rx_runner_builtin_questions')
    expect(result.rows).toHaveLength(builtins.length)
    for (const q of builtins) {
      expect(result.rows.find(row => row.key === q.rewardKey)?.question).toEqual({ stem: q.q, options: q.options, correctIndex: q.answer })
    }
  })

  it('checks ownership, authentication, and direct-write permissions', async () => {
    await expect(start(false, [ids[6]])).rejects.toThrow(/belong to your account/)
    await expect(db.exec('select * from public.rx_runner_runs')).rejects.toThrow(/permission denied/)
    await expect(db.exec(`insert into public.rx_runner_answers(run_id,event_id,eligible,is_correct) values ('${randomUUID()}', '${randomUUID()}', true, true)`)).rejects.toThrow(/permission denied/)
    const run = await start()
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [other])
    await expect(answer(run)).rejects.toThrow(/not found/)
    await db.query("select set_config('request.jwt.claim.sub', '', false)")
    await expect(start()).rejects.toThrow(/Authentication/)
  })

  it('closes the old session on restart and expires abandoned runs', async () => {
    const run = await start()
    await start()
    await expect(answer(run)).rejects.toThrow(/has ended/)
    const current = await start()
    await asOwner(`update public.rx_runner_runs set created_at = now() - interval '3 hours' where id = '${current}'`)
    await expect(answer(current)).rejects.toThrow(/has ended/)
  })

  it('keeps the run snapshot stable if the source question is edited later', async () => {
    const run = await start()
    await asOwner(`update public.practice_items set answer = '{"correctIndex":0}'::jsonb where id = '${ids[0]}'`)
    expect((await answer(run)).answer_points).toBe(10)
  })

  it('includes game answer points and streak bonuses in the existing weekly and monthly leaderboard', async () => {
    const run = await start()
    for (const id of ids.slice(0, 3)) await answer(run, `practice:${id}`)
    for (const period of ['week', 'month']) {
      const result = await db.query<{ points: number | string }>('select * from public.get_leaderboard($1)', [period])
      expect(Number(result.rows[0].points)).toBe(35)
    }
  })

  it('deduplicates concurrent submissions of the same gate', async () => {
    const run = await start()
    const event = randomUUID()
    const results = await Promise.all([answer(run, undefined, 2, event), answer(run, undefined, 2, event)])
    expect(results[0]).toEqual(results[1])
    expect(await total()).toBe(10)
  })

  it('retains existing practice and set-bonus ledger constraints', async () => {
    await db.exec('reset role')
    const attempt = randomUUID()
    await db.query("insert into public.leaderboard_points(user_id, points, source, attempt_id) values ($1,10,'correct_answer',$2)", [user, attempt])
    await expect(db.query("insert into public.leaderboard_points(user_id, points, source) values ($1,999,'rx_runner_streak')", [user])).rejects.toThrow(/check constraint/)
    expect(await total()).toBe(10)
  })
})
