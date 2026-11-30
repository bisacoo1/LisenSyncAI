create table if not exists public.study_group_messages (
  id uuid primary key default gen_random_uuid(),
  block_id uuid not null references public.study_blocks(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index if not exists study_group_messages_block_created_idx
  on public.study_group_messages(block_id, created_at desc);

alter table public.study_group_messages enable row level security;
revoke all on public.study_group_messages from public, anon, authenticated;

drop policy if exists study_group_messages_member_select on public.study_group_messages;
create policy study_group_messages_member_select on public.study_group_messages
  for select using (public.is_study_block_member(block_id));

drop policy if exists study_group_messages_member_insert on public.study_group_messages;
create policy study_group_messages_member_insert on public.study_group_messages
  for insert with check (
    sender_id = auth.uid()
    and public.is_study_block_member(block_id)
  );

create or replace function public.create_study_group(p_name text, p_member_ids uuid[])
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_block_id uuid;
  v_member_id uuid;
begin
  if v_user_id is null then raise exception 'Authentication is required.'; end if;
  if char_length(v_name) < 2 or char_length(v_name) > 80 then
    raise exception 'Group name must be between 2 and 80 characters.';
  end if;

  insert into public.study_blocks(owner_id, name)
  values (v_user_id, v_name)
  returning id into v_block_id;

  insert into public.study_block_members(block_id, user_id, role)
  values (v_block_id, v_user_id, 'owner');

  foreach v_member_id in array coalesce(p_member_ids, '{}'::uuid[])
  loop
    if v_member_id is distinct from v_user_id
      and exists (
        select 1 from public.friendships f
        where f.status = 'accepted'
          and ((f.requester_id = v_user_id and f.addressee_id = v_member_id)
            or (f.requester_id = v_member_id and f.addressee_id = v_user_id))
      ) then
      insert into public.study_block_members(block_id, user_id, role)
      values (v_block_id, v_member_id, 'member')
      on conflict (block_id, user_id) do nothing;
    end if;
  end loop;

  return v_block_id;
end;
$$;

create or replace function public.get_study_groups()
returns table(
  block_id uuid,
  name text,
  member_count integer
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then raise exception 'Authentication is required.'; end if;

  return query
  select b.id,
    b.name,
    count(m.user_id)::integer
  from public.study_blocks b
  join public.study_block_members my_membership
    on my_membership.block_id = b.id and my_membership.user_id = v_user_id
  left join public.study_block_members m on m.block_id = b.id
  group by b.id, b.name
  order by lower(b.name);
end;
$$;

create or replace function public.get_study_group_messages(p_block_id uuid)
returns table(
  message_id uuid,
  sender_id uuid,
  body text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then raise exception 'Authentication is required.'; end if;
  if p_block_id is null or not public.is_study_block_member(p_block_id) then
    raise exception 'You are not a member of this group.';
  end if;

  return query
  select recent.id, recent.sender_id, recent.body, recent.created_at
  from (
    select m.id, m.sender_id, m.body, m.created_at
    from public.study_group_messages m
    where m.block_id = p_block_id
    order by m.created_at desc, m.id desc
    limit 100
  ) recent
  order by recent.created_at, recent.id;
end;
$$;

create or replace function public.send_study_group_message(p_block_id uuid, p_message text)
returns table(
  message_id uuid,
  sender_id uuid,
  body text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_body text := btrim(coalesce(p_message, ''));
begin
  if v_user_id is null then raise exception 'Authentication is required.'; end if;
  if p_block_id is null or not public.is_study_block_member(p_block_id) then
    raise exception 'You are not a member of this group.';
  end if;
  if char_length(v_body) = 0 then raise exception 'Message cannot be empty.'; end if;
  if char_length(v_body) > 2000 then raise exception 'Message must be 2000 characters or fewer.'; end if;

  return query
  insert into public.study_group_messages as inserted_message(block_id, sender_id, body)
  values (p_block_id, v_user_id, v_body)
  returning inserted_message.id, inserted_message.sender_id,
    inserted_message.body, inserted_message.created_at;
end;
$$;

create or replace function public.share_reviewers_with_group(p_material_ids uuid[], p_block_id uuid)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_member_id uuid;
  v_material_id uuid;
  v_shared_count integer := 0;
begin
  if p_material_ids is null or coalesce(cardinality(p_material_ids), 0) = 0 then
    raise exception 'Choose at least one reviewer to share.';
  end if;
  if p_block_id is null or not public.is_study_block_member(p_block_id) then
    raise exception 'You are not a member of this group.';
  end if;

  for v_member_id in
    select m.user_id
    from public.study_block_members m
    where m.block_id = p_block_id and m.user_id <> auth.uid()
  loop
    foreach v_material_id in array p_material_ids
    loop
      perform public.share_reviewer_with_friend(v_material_id, v_member_id);
      v_shared_count := v_shared_count + 1;
    end loop;
  end loop;

  return v_shared_count;
end;
$$;

revoke all on function public.create_study_group(text, uuid[]) from public, anon, authenticated;
grant execute on function public.create_study_group(text, uuid[]) to authenticated;
revoke all on function public.get_study_groups() from public, anon, authenticated;
grant execute on function public.get_study_groups() to authenticated;
revoke all on function public.get_study_group_messages(uuid) from public, anon, authenticated;
grant execute on function public.get_study_group_messages(uuid) to authenticated;
revoke all on function public.send_study_group_message(uuid, text) from public, anon, authenticated;
grant execute on function public.send_study_group_message(uuid, text) to authenticated;
revoke all on function public.share_reviewers_with_group(uuid[], uuid) from public, anon, authenticated;
grant execute on function public.share_reviewers_with_group(uuid[], uuid) to authenticated;
