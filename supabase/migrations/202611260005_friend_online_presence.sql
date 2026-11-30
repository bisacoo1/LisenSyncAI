create table if not exists public.friend_presence (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  last_seen_at timestamptz not null default now()
);

alter table public.friend_presence enable row level security;
revoke all on public.friend_presence from PUBLIC, anon, authenticated;

create or replace function public.touch_my_presence()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then raise exception 'Authentication is required.'; end if;

  insert into public.friend_presence(user_id, last_seen_at)
  values (v_user_id, now())
  on conflict (user_id) do update set last_seen_at = excluded.last_seen_at;
end;
$$;

revoke all on function public.touch_my_presence() from PUBLIC, anon, authenticated;
grant execute on function public.touch_my_presence() to authenticated;

drop function public.get_friend_connections();
create function public.get_friend_connections()
returns table(
  friendship_id uuid,
  user_id uuid,
  display_name text,
  avatar_id text,
  avatar_path text,
  avatar_border text,
  level integer,
  status text,
  direction text,
  is_online boolean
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
  select f.id,
    p.id,
    coalesce(nullif(trim(p.full_name), ''), 'Pharmora Student'),
    p.avatar_id, p.avatar_path, p.avatar_border, coalesce(p.level, 1),
    f.status,
    case when f.status = 'accepted' then 'friend'
      when f.requester_id = v_user_id then 'outgoing'
      else 'incoming'
    end,
    case when f.status = 'accepted'
      then coalesce(pr.last_seen_at >= now() - interval '90 seconds', false)
      else false
    end
  from public.friendships f
  join public.profiles p
    on p.id = case when f.requester_id = v_user_id then f.addressee_id else f.requester_id end
  left join public.friend_presence pr on pr.user_id = p.id
  where f.requester_id = v_user_id or f.addressee_id = v_user_id
  order by case when f.status = 'pending' and f.addressee_id = v_user_id then 0
    when f.status = 'pending' then 1 else 2 end,
    lower(coalesce(p.full_name, ''));
end;
$$;

revoke all on function public.get_friend_connections() from PUBLIC, anon, authenticated;
grant execute on function public.get_friend_connections() to authenticated;
