create table if not exists public.friend_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  check (sender_id <> recipient_id)
);

create index if not exists friend_messages_sender_recipient_created_idx
  on public.friend_messages(sender_id, recipient_id, created_at desc);
create index if not exists friend_messages_recipient_sender_created_idx
  on public.friend_messages(recipient_id, sender_id, created_at desc);

alter table public.friend_messages enable row level security;
revoke all on public.friend_messages from PUBLIC, anon, authenticated;

create or replace function public.get_friend_messages(p_friend_id uuid)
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
  if p_friend_id is null or p_friend_id = v_user_id then raise exception 'Choose a friend to message.'; end if;
  if not exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and ((f.requester_id = v_user_id and f.addressee_id = p_friend_id)
        or (f.requester_id = p_friend_id and f.addressee_id = v_user_id))
  ) then
    raise exception 'Messaging is available only between accepted friends.';
  end if;

  return query
  select recent.id, recent.sender_id, recent.body, recent.created_at
  from (
    select m.id, m.sender_id, m.body, m.created_at
    from public.friend_messages m
    where (m.sender_id = v_user_id and m.recipient_id = p_friend_id)
      or (m.sender_id = p_friend_id and m.recipient_id = v_user_id)
    order by m.created_at desc, m.id desc
    limit 100
  ) recent
  order by recent.created_at, recent.id;
end;
$$;

create or replace function public.send_friend_message(p_friend_id uuid, p_message text)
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
  if p_friend_id is null or p_friend_id = v_user_id then raise exception 'Choose a friend to message.'; end if;
  if char_length(v_body) = 0 then raise exception 'Message cannot be empty.'; end if;
  if char_length(v_body) > 2000 then raise exception 'Message must be 2000 characters or fewer.'; end if;
  if not exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and ((f.requester_id = v_user_id and f.addressee_id = p_friend_id)
        or (f.requester_id = p_friend_id and f.addressee_id = v_user_id))
  ) then
    raise exception 'Messaging is available only between accepted friends.';
  end if;

  return query
  insert into public.friend_messages as inserted_message(sender_id, recipient_id, body)
  values (v_user_id, p_friend_id, v_body)
  returning inserted_message.id, inserted_message.sender_id, inserted_message.body, inserted_message.created_at;
end;
$$;

revoke all on function public.get_friend_messages(uuid) from PUBLIC, anon, authenticated;
grant execute on function public.get_friend_messages(uuid) to authenticated;
revoke all on function public.send_friend_message(uuid, text) from PUBLIC, anon, authenticated;
grant execute on function public.send_friend_message(uuid, text) to authenticated;
