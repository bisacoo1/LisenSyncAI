alter table public.practice_items
  drop constraint if exists practice_items_type_check;

alter table public.practice_items
  add constraint practice_items_type_check
  check (type in ('mcq', 'diagnosis', 'sequence', 'flashcard_drill', 'enumeration', 'identification', 'calculation'));

drop function if exists public.update_review_practice_item(uuid, uuid, jsonb, jsonb, text);

create or replace function public.update_review_practice_item(
  p_item_id uuid,
  p_material_id uuid,
  p_question jsonb,
  p_answer jsonb,
  p_hint text,
  p_rationale text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then raise exception 'Authentication is required.'; end if;
  if p_question is null or p_answer is null then raise exception 'A question and answer are required.'; end if;

  update public.practice_items
  set question = p_question,
      answer = p_answer,
      rationale = case when p_rationale is null then rationale else nullif(trim(p_rationale), '') end,
      hint = nullif(trim(p_hint), '')
  where id = p_item_id
    and material_id = p_material_id
    and user_id = v_user_id;
  if not found then raise exception 'Study question not found.'; end if;

  delete from public.attempts
  where practice_item_id = p_item_id and user_id = v_user_id;
end;
$$;

create or replace function public.start_practice_session(p_practice_item_ids uuid[])
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_total integer;
  v_type_count integer;
  v_subject_count integer;
  v_type text;
  v_subject text;
  v_session_id uuid;
begin
  if v_user_id is null then raise exception 'Authentication is required.'; end if;
  if p_practice_item_ids is null or cardinality(p_practice_item_ids) = 0 or cardinality(p_practice_item_ids) > 1000 then
    raise exception 'Practice session items are invalid.';
  end if;
  if cardinality(p_practice_item_ids) <> (
    select count(distinct input.item_id) from unnest(p_practice_item_ids) as input(item_id)
  ) then
    raise exception 'Practice session contains duplicate items.';
  end if;

  select count(*), count(distinct i.type), count(distinct i.subject), min(i.type), min(i.subject)
  into v_total, v_type_count, v_subject_count, v_type, v_subject
  from public.practice_items i
  where i.user_id = v_user_id and i.id = any(p_practice_item_ids);

  if v_total <> cardinality(p_practice_item_ids)
    or v_type_count <> 1
    or v_subject_count <> 1
    or v_type not in ('mcq', 'identification', 'enumeration', 'calculation') then
    raise exception 'Practice session must contain your questions from one eligible study mode and subject.';
  end if;

  insert into public.practice_sessions(user_id, practice_item_ids, total_questions)
  values (v_user_id, p_practice_item_ids, v_total)
  returning id into v_session_id;
  return v_session_id;
end;
$$;

revoke all on function public.update_review_practice_item(uuid, uuid, jsonb, jsonb, text, text) from PUBLIC, anon, authenticated;
grant execute on function public.update_review_practice_item(uuid, uuid, jsonb, jsonb, text, text) to authenticated;

create or replace function public.record_practice_attempt(
  p_practice_item_id uuid,
  p_response jsonb,
  p_session_id uuid default null
)
returns table(is_correct boolean, previous_level integer, level integer, points_awarded integer)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_item public.practice_items%rowtype;
  v_correct boolean := false;
  v_user_text text;
  v_user_order text[];
  v_expected_order text[];
  v_expected_count integer;
  v_matched_count integer;
  v_input_count integer;
  v_distinct_input_count integer;
  v_attempt_id uuid;
  v_points_awarded integer := 0;
begin
  if v_user_id is null then raise exception 'Authentication is required.'; end if;
  select i.* into v_item
  from public.practice_items i
  where i.id = p_practice_item_id and i.user_id = v_user_id
  for update;
  if not found then raise exception 'Practice item not found.'; end if;

  if p_session_id is not null then
    if v_item.type not in ('mcq', 'identification', 'enumeration', 'calculation') then
      raise exception 'Practice session is invalid or already complete.';
    end if;
    perform 1 from public.practice_sessions s
    where s.id = p_session_id and s.user_id = v_user_id
      and s.completed_at is null and p_practice_item_id = any(s.practice_item_ids)
    for update;
    if not found then
      raise exception 'Practice session is invalid or already complete.';
    end if;
  end if;

  if v_item.type = 'mcq' then
    v_correct := jsonb_typeof(p_response) = 'object'
      and coalesce(p_response->>'selected', '') ~ '^[0-9]+$'
      and p_response->>'selected' = v_item.answer->>'correctIndex';
  elsif v_item.type in ('diagnosis', 'identification') then
    v_user_text := public.normalize_answer_text(p_response->>'text');
    if v_user_text <> '' then
      select exists (
        select 1
        from jsonb_array_elements_text(
          jsonb_build_array(v_item.answer->'expected')
            || coalesce(v_item.answer->'acceptable', '[]'::jsonb)
        ) candidate(value)
        where public.normalize_answer_text(candidate.value) <> ''
          and v_user_text = public.normalize_answer_text(candidate.value)
      ) into v_correct;
    end if;
  elsif v_item.type = 'sequence' then
    if jsonb_typeof(p_response->'order') = 'array'
      and jsonb_typeof(v_item.answer->'order') = 'array'
      and jsonb_array_length(p_response->'order') >= 2
      and jsonb_array_length(p_response->'order') = jsonb_array_length(v_item.answer->'order') then
      select array_agg(public.normalize_answer_text(value) order by ordinality)
      into v_user_order
      from jsonb_array_elements_text(p_response->'order') with ordinality;
      select array_agg(public.normalize_answer_text(value) order by ordinality)
      into v_expected_order
      from jsonb_array_elements_text(v_item.answer->'order') with ordinality;
      v_correct := v_user_order = v_expected_order;
    end if;
  elsif v_item.type = 'enumeration' then
    v_user_text := coalesce(p_response->>'text', '');
    select count(*) into v_expected_count
    from jsonb_array_elements_text(v_item.answer->'items');
    select count(*) into v_matched_count
    from regexp_split_to_table(v_user_text, E'[\\n,;]+') user_part(value)
    where public.normalize_answer_text(user_part.value) <> ''
      and exists (
        select 1 from jsonb_array_elements_text(v_item.answer->'items') expected_part(value)
        where public.normalize_answer_text(expected_part.value) <> ''
          and public.normalize_answer_text(user_part.value) = public.normalize_answer_text(expected_part.value)
      );
    select count(*), count(distinct public.normalize_answer_text(user_part.value))
    into v_input_count, v_distinct_input_count
    from regexp_split_to_table(v_user_text, E'[\\n,;]+') user_part(value)
    where public.normalize_answer_text(user_part.value) <> '';
    v_correct := v_expected_count > 0
      and v_matched_count = v_expected_count
      and v_input_count = v_expected_count
      and v_distinct_input_count = v_expected_count;
  elsif v_item.type = 'calculation' then
    if jsonb_typeof(p_response) = 'object'
      and coalesce(p_response->>'value', '') ~ '^[+-]?([0-9]+([.][0-9]*)?|[.][0-9]+)$'
      and coalesce(v_item.answer->>'value', '') ~ '^[+-]?([0-9]+([.][0-9]*)?|[.][0-9]+)$'
      and coalesce(v_item.answer->>'precision', '') ~ '^[0-6]$' then
      v_correct := round((p_response->>'value')::numeric, (v_item.answer->>'precision')::integer)
        = round((v_item.answer->>'value')::numeric, (v_item.answer->>'precision')::integer);
    end if;
  else
    raise exception 'This practice item type cannot record an answer.';
  end if;

  insert into public.attempts (
    user_id, practice_item_id, board_program, subject, type, user_response, is_correct, session_id
  ) values (
    v_user_id, v_item.id, v_item.board_program, v_item.subject, v_item.type, p_response, v_correct, p_session_id
  ) returning id into v_attempt_id;

  if v_correct and v_item.type in ('mcq', 'identification', 'enumeration', 'calculation') then
    insert into public.leaderboard_points(user_id, points, source, attempt_id)
    values (v_user_id, 10, 'correct_answer', v_attempt_id)
    on conflict (attempt_id) where attempt_id is not null do nothing;
    if found then v_points_awarded := 10; end if;
  end if;

  return query
  select v_correct, progress.previous_level, progress.level, v_points_awarded
  from public.update_my_profile_progress(case when v_correct then 1 else 0 end, 1) progress;
end;
$$;
