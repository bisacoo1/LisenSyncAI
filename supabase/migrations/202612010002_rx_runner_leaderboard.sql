-- Arcade score is not leaderboard currency. Only server-checked answers earn
-- 10 points, plus 5 for every third consecutive, distinct eligible answer.
create table public.rx_runner_builtin_questions (
  key text primary key,
  question jsonb not null
);

-- Canonical built-in questions, never trusted from the client.
insert into public.rx_runner_builtin_questions(key, question) values
  ('builtin-1', '{"stem": "Which receptor does Albuterol primarily target?", "options": ["Beta-2", "Alpha-1", "Muscarinic"], "correctIndex": 0}'::jsonb),
  ('builtin-2', '{"stem": "What is the specific antidote for Acetaminophen overdose?", "options": ["N-Acetylcysteine", "Naloxone", "Flumazenil"], "correctIndex": 0}'::jsonb),
  ('builtin-3', '{"stem": "Which drug class does Lisinopril belong to?", "options": ["ACE Inhibitor", "ARB", "Beta Blocker"], "correctIndex": 0}'::jsonb),
  ('builtin-4', '{"stem": "Warfarin inhibits synthesis of clotting factors dependent on:", "options": ["Vitamin K", "Vitamin B12", "Calcium"], "correctIndex": 0}'::jsonb),
  ('builtin-5', '{"stem": "First-line emergency treatment for acute anaphylaxis?", "options": ["IM Epinephrine", "IV Diphenhydramine", "Oral Prednisone"], "correctIndex": 0}'::jsonb),
  ('builtin-6', '{"stem": "Which statin can be taken at any time of day due to long half-life?", "options": ["Atorvastatin", "Simvastatin", "Lovastatin"], "correctIndex": 0}'::jsonb),
  ('builtin-7', '{"stem": "What electrolyte abnormality is a classic side effect of Furosemide?", "options": ["Hypokalemia", "Hyperkalemia", "Hypermagnesemia"], "correctIndex": 0}'::jsonb),
  ('builtin-8', '{"stem": "Which antibiotic carries a black box warning for tendon rupture?", "options": ["Ciprofloxacin", "Amoxicillin", "Azithromycin"], "correctIndex": 0}'::jsonb),
  ('builtin-9', '{"stem": "Metformin is contraindicated in severe renal impairment due to risk of:", "options": ["Lactic Acidosis", "Hypoglycemia", "Pancreatitis"], "correctIndex": 0}'::jsonb),
  ('builtin-10', '{"stem": "Which medication reverses opioid-induced respiratory depression?", "options": ["Naloxone", "Protamine", "Atropine"], "correctIndex": 0}'::jsonb),
  ('builtin-11', '{"stem": "Omeprazole reduces gastric acid secretion by inhibiting:", "options": ["H+/K+ ATPase", "H2 Receptors", "M3 Receptors"], "correctIndex": 0}'::jsonb),
  ('builtin-12', '{"stem": "Which insulin has NO pronounced peak and lasts ~24 hours?", "options": ["Insulin Glargine", "Insulin Lispro", "Regular Insulin"], "correctIndex": 0}'::jsonb),
  ('builtin-13', '{"stem": "Target INR therapeutic range for most patients on Warfarin (e.g., AFib)?", "options": ["2.0 – 3.0", "1.0 – 1.5", "4.0 – 5.0"], "correctIndex": 0}'::jsonb),
  ('builtin-14', '{"stem": "Which antiplatelet agent irreversibly inhibits COX-1?", "options": ["Aspirin", "Clopidogrel", "Ticagrelor"], "correctIndex": 0}'::jsonb),
  ('builtin-15', '{"stem": "Digoxin toxicity risk increases significantly in the presence of:", "options": ["Hypokalemia", "Hypernatremia", "Hyperglycemia"], "correctIndex": 0}'::jsonb),
  ('builtin-16', '{"stem": "Which medication is used to reverse Unfractionated Heparin?", "options": ["Protamine Sulfate", "Vitamin K", "Idarucizumab"], "correctIndex": 0}'::jsonb);

create table public.rx_runner_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  question_bank jsonb not null,
  streak integer not null default 0,
  total_points integer not null default 0,
  bonus_points integer not null default 0,
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
create index rx_runner_runs_user_idx on public.rx_runner_runs(user_id, created_at desc);

create table public.rx_runner_answers (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.rx_runner_runs(id) on delete cascade,
  event_id uuid not null,
  question_key text,
  eligible boolean not null,
  is_correct boolean not null,
  answer_points integer not null default 0 check (answer_points in (0, 10)),
  bonus_points integer not null default 0 check (bonus_points in (0, 5)),
  created_at timestamptz not null default now(),
  unique (run_id, event_id)
);
create unique index rx_runner_one_answer_per_question_idx
  on public.rx_runner_answers(run_id, question_key) where eligible;

alter table public.leaderboard_points
  add column rx_runner_answer_id uuid references public.rx_runner_answers(id) on delete cascade;
alter table public.leaderboard_points drop constraint leaderboard_points_source_check;
alter table public.leaderboard_points drop constraint leaderboard_points_check;
alter table public.leaderboard_points
  add constraint leaderboard_points_source_check check (source in ('correct_answer', 'practice_bonus', 'rx_runner_answer', 'rx_runner_streak')),
  add constraint leaderboard_points_check check (
    (source = 'correct_answer' and attempt_id is not null and practice_session_id is null and rx_runner_answer_id is null)
    or (source = 'practice_bonus' and attempt_id is null and practice_session_id is not null and rx_runner_answer_id is null and points = 20)
    or (source = 'rx_runner_answer' and attempt_id is null and practice_session_id is null and rx_runner_answer_id is not null and points = 10)
    or (source = 'rx_runner_streak' and attempt_id is null and practice_session_id is null and rx_runner_answer_id is not null and points = 5)
  );
create unique index leaderboard_points_rx_runner_answer_idx
  on public.leaderboard_points(rx_runner_answer_id, source) where rx_runner_answer_id is not null;

alter table public.rx_runner_builtin_questions enable row level security;
alter table public.rx_runner_runs enable row level security;
alter table public.rx_runner_answers enable row level security;
revoke all on public.rx_runner_builtin_questions, public.rx_runner_runs, public.rx_runner_answers from PUBLIC, anon, authenticated;

create or replace function public.start_rx_runner_run(p_practice_item_ids uuid[], p_include_builtin boolean default false)
returns uuid
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_bank jsonb := '{}'::jsonb;
  v_item public.practice_items%rowtype;
  v_id uuid;
  v_options jsonb;
  v_correct integer;
begin
  if v_user is null then raise exception 'Authentication is required.'; end if;
  if p_practice_item_ids is null or cardinality(p_practice_item_ids) > 500 then
    raise exception 'Invalid runner question list.';
  end if;
  -- A caller cannot reference another learner's questions, including hidden ones.
  if exists (
    select 1 from unnest(p_practice_item_ids) input(id)
    where not exists (select 1 from public.practice_items i where i.id = input.id and i.user_id = v_user and i.type = 'mcq')
  ) then raise exception 'Runner questions must belong to your account.'; end if;

  for v_item in select * from public.practice_items i where i.id = any(p_practice_item_ids) and i.user_id = v_user and i.type = 'mcq'
  loop
    v_options := v_item.question->'options';
    if jsonb_typeof(v_options) is distinct from 'array' then continue; end if;
    if jsonb_array_length(v_options) < 3 or jsonb_array_length(v_options) > 10
      or coalesce(v_item.question->>'stem', '') = ''
      or coalesce(v_item.answer->>'correctIndex', '') !~ '^[0-9]$' then continue; end if;
    v_correct := (v_item.answer->>'correctIndex')::integer;
    if v_correct >= jsonb_array_length(v_options) then continue; end if;
    if exists (select 1 from jsonb_array_elements(v_options) o where jsonb_typeof(o) <> 'string' or trim(o #>> '{}') = '')
      or (select count(distinct o) from jsonb_array_elements(v_options) o) <> jsonb_array_length(v_options) then continue; end if;
    v_bank := v_bank || jsonb_build_object('practice:' || v_item.id::text, jsonb_build_object(
      'stem', v_item.question->>'stem', 'options', v_options, 'correctIndex', v_correct
    ));
  end loop;
  if p_include_builtin then
    v_bank := v_bank || coalesce((select jsonb_object_agg(b.key, b.question) from public.rx_runner_builtin_questions b), '{}'::jsonb);
  end if;
  -- Starting a new run invalidates previous sessions, preventing parallel runs
  -- from being used to submit the same gate repeatedly on different sessions.
  -- Serialize run starts without blocking the profile foreign-key checks
  -- performed by concurrent, already-submitted leaderboard awards.
  perform 1 from public.profiles where id = v_user for no key update;
  update public.rx_runner_runs set closed_at = now() where user_id = v_user and closed_at is null;
  insert into public.rx_runner_runs(user_id, question_bank) values (v_user, v_bank) returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.record_rx_runner_answer(
  p_run_id uuid, p_event_id uuid, p_question_key text,
  p_stem text, p_options jsonb, p_selected integer
)
returns table(eligible boolean, is_correct boolean, answer_points integer, bonus_points integer, total_points integer, total_bonus_points integer, streak integer)
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_run public.rx_runner_runs%rowtype;
  v_previous public.rx_runner_answers%rowtype;
  v_question jsonb;
  v_eligible boolean := false;
  v_correct boolean := false;
  v_base integer := 0;
  v_bonus integer := 0;
  v_answer_id uuid;
begin
  if v_user is null then raise exception 'Authentication is required.'; end if;
  if p_event_id is null then raise exception 'A runner answer event is required.'; end if;
  select * into v_run from public.rx_runner_runs r where r.id = p_run_id and r.user_id = v_user for update;
  if not found then raise exception 'Runner session not found.'; end if;
  -- Return already-committed results even after closing, making network retries
  -- idempotent. The locked session also serializes concurrent gate submissions.
  select * into v_previous from public.rx_runner_answers a where a.run_id = p_run_id and a.event_id = p_event_id;
  if found then
    return query select v_previous.eligible, v_previous.is_correct, v_previous.answer_points, v_previous.bonus_points,
      v_run.total_points, v_run.bonus_points, v_run.streak;
    return;
  end if;
  if v_run.closed_at is not null or v_run.created_at < now() - interval '2 hours' then
    raise exception 'Runner session has ended. Start another run to earn points.';
  end if;
  if length(coalesce(p_question_key, '')) > 100 or length(coalesce(p_stem, '')) > 20000
    or octet_length(coalesce(p_options::text, '')) > 50000 then raise exception 'Invalid runner answer payload.'; end if;
  v_question := v_run.question_bank->p_question_key;
  -- Validate the displayed question and the shuffled THREE lane options against
  -- the server snapshot. Lane numbers are NOT original MCQ answer indexes.
  if v_question is not null and p_stem = v_question->>'stem'
    and jsonb_typeof(p_options) = 'array' then
    if jsonb_array_length(p_options) = 3 and p_selected between 0 and 2 then
      v_eligible := not exists (select 1 from jsonb_array_elements(p_options) o where not (v_question->'options' @> jsonb_build_array(o)))
        and (select count(distinct o) from jsonb_array_elements(p_options) o) = 3
        and p_options @> jsonb_build_array(v_question->'options'->((v_question->>'correctIndex')::integer))
        and not exists (select 1 from public.rx_runner_answers a where a.run_id = p_run_id and a.question_key = p_question_key and a.eligible);
      v_correct := v_eligible and p_options->p_selected = v_question->'options'->((v_question->>'correctIndex')::integer);
    end if;
  end if;
  if v_correct then
    v_base := 10;
    v_run.streak := v_run.streak + 1;
    if v_run.streak % 3 = 0 then v_bonus := 5; end if;
  else
    -- Wrong, repeated, edited, or local-only questions cannot build a rewarded streak.
    v_run.streak := 0;
  end if;
  insert into public.rx_runner_answers(run_id, event_id, question_key, eligible, is_correct, answer_points, bonus_points)
    values (p_run_id, p_event_id, p_question_key, v_eligible, v_correct, v_base, v_bonus) returning id into v_answer_id;
  if v_base > 0 then
    insert into public.leaderboard_points(user_id, points, source, rx_runner_answer_id)
      values (v_user, v_base, 'rx_runner_answer', v_answer_id);
  end if;
  if v_bonus > 0 then
    insert into public.leaderboard_points(user_id, points, source, rx_runner_answer_id)
      values (v_user, v_bonus, 'rx_runner_streak', v_answer_id);
  end if;
  update public.rx_runner_runs r set streak = v_run.streak,
    total_points = r.total_points + v_base + v_bonus, bonus_points = r.bonus_points + v_bonus
    where r.id = p_run_id returning r.* into v_run;
  return query select v_eligible, v_correct, v_base, v_bonus, v_run.total_points, v_run.bonus_points, v_run.streak;
end;
$$;

create or replace function public.finish_rx_runner_run(p_run_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'Authentication is required.'; end if;
  update public.rx_runner_runs set closed_at = coalesce(closed_at, now()) where id = p_run_id and user_id = auth.uid();
  if not found then raise exception 'Runner session not found.'; end if;
end;
$$;

revoke all on function public.start_rx_runner_run(uuid[], boolean) from PUBLIC, anon, authenticated;
revoke all on function public.record_rx_runner_answer(uuid, uuid, text, text, jsonb, integer) from PUBLIC, anon, authenticated;
revoke all on function public.finish_rx_runner_run(uuid) from PUBLIC, anon, authenticated;
grant execute on function public.start_rx_runner_run(uuid[], boolean) to authenticated;
grant execute on function public.record_rx_runner_answer(uuid, uuid, text, text, jsonb, integer) to authenticated;
grant execute on function public.finish_rx_runner_run(uuid) to authenticated;

notify pgrst, 'reload schema';
