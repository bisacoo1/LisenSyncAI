create or replace function public.can_view_profile_avatar(p_profile_id text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id::text = p_profile_id
      and (
        p.id = auth.uid()
        or exists (
          select 1
          from public.friendships f
          where (f.requester_id = auth.uid() and f.addressee_id = p.id)
            or (f.requester_id = p.id and f.addressee_id = auth.uid())
        )
      )
  );
$$;

revoke all on function public.can_view_profile_avatar(text) from public, anon, authenticated;
grant execute on function public.can_view_profile_avatar(text) to authenticated;

drop policy if exists profile_avatars_select_connections on storage.objects;
create policy profile_avatars_select_connections on storage.objects
  for select
  using (
    bucket_id = 'profile-avatars'
    and public.can_view_profile_avatar((storage.foldername(name))[1])
  );
