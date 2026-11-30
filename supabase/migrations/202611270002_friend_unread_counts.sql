do $$
begin
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'friend_messages'
      and column_name = 'read_at'
  ) then
    alter table public.friend_messages add column read_at timestamptz;
    update public.friend_messages set read_at = created_at;
  end if;
end;
$$;

alter table public.study_block_members
  add column if not exists messages_read_at timestamptz not null default now();

create or replace function public.mark_friend_messages_read(p_friend_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then raise exception 'Authentication is required.'; end if;
  if p_friend_id is null or p_friend_id = v_user_id then raise exception 'Choose a friend to message.'; end if;
  if not exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and ((f.requester_id = v_user_id and f.addressee_id = p_friend_id)
        or (f.requester_id = p_friend_id and f.addressee_id = v_user_id))
  ) then
    raise exception 'Messaging is available only between accepted friends.';
  end if;

  update public.friend_messages
  set read_at = clock_timestamp()
  where sender_id = p_friend_id
    and recipient_id = v_user_id
    and read_at is null;
end;
$$;

create or replace function public.mark_study_group_messages_read(p_block_id uuid)
returns void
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

  update public.study_block_members membership
  set messages_read_at = clock_timestamp()
  where membership.block_id = p_block_id
    and membership.user_id = v_user_id
    and exists (
      select 1
      from public.study_group_messages message
      where message.block_id = p_block_id
        and message.sender_id <> v_user_id
        and message.created_at > membership.messages_read_at
    );
end;
$$;

create or replace function public.get_unread_friend_message_count()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_count bigint;
begin
  if v_user_id is null then raise exception 'Authentication is required.'; end if;

  select
    (select count(*)
     from public.friend_messages message
     where message.recipient_id = v_user_id
       and message.read_at is null)
    +
    (select count(*)
     from public.study_block_members membership
     join public.study_group_messages message on message.block_id = membership.block_id
     where membership.user_id = v_user_id
       and message.sender_id <> v_user_id
       and message.created_at > membership.messages_read_at)
  into v_count;

  return v_count::integer;
end;
$$;

revoke all on function public.mark_friend_messages_read(uuid) from public, anon, authenticated;
grant execute on function public.mark_friend_messages_read(uuid) to authenticated;
revoke all on function public.mark_study_group_messages_read(uuid) from public, anon, authenticated;
grant execute on function public.mark_study_group_messages_read(uuid) to authenticated;
revoke all on function public.get_unread_friend_message_count() from public, anon, authenticated;
grant execute on function public.get_unread_friend_message_count() to authenticated;
