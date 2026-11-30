create or replace function public.is_study_block_member(p_block_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.study_block_members m
    where m.block_id = p_block_id
      and m.user_id = auth.uid()
  );
$$;

create or replace function public.is_study_block_owner(p_block_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.study_blocks b
    where b.id = p_block_id
      and b.owner_id = auth.uid()
  );
$$;

revoke all on function public.is_study_block_member(uuid) from public, anon;
revoke all on function public.is_study_block_owner(uuid) from public, anon;
grant execute on function public.is_study_block_member(uuid) to authenticated;
grant execute on function public.is_study_block_owner(uuid) to authenticated;

drop policy if exists study_blocks_member_select on public.study_blocks;
create policy study_blocks_member_select on public.study_blocks
  for select using (public.is_study_block_member(id));

drop policy if exists study_block_members_member_select on public.study_block_members;
create policy study_block_members_member_select on public.study_block_members
  for select using (public.is_study_block_member(block_id));

drop policy if exists study_block_members_owner_insert on public.study_block_members;
create policy study_block_members_owner_insert on public.study_block_members
  for insert with check (public.is_study_block_owner(block_id));

drop policy if exists study_block_members_owner_delete on public.study_block_members;
create policy study_block_members_owner_delete on public.study_block_members
  for delete using (public.is_study_block_owner(block_id));

drop policy if exists study_block_reviewers_member_select on public.study_block_reviewers;
create policy study_block_reviewers_member_select on public.study_block_reviewers
  for select using (public.is_study_block_member(block_id));

drop policy if exists study_block_reviewers_member_insert on public.study_block_reviewers;
create policy study_block_reviewers_member_insert on public.study_block_reviewers
  for insert with check (
    added_by = auth.uid()
    and public.is_study_block_member(block_id)
    and exists (
      select 1
      from public.review_materials r
      where r.id = material_id
        and r.user_id = auth.uid()
    )
  );

drop policy if exists study_block_reviewers_member_delete on public.study_block_reviewers;
create policy study_block_reviewers_member_delete on public.study_block_reviewers
  for delete using (
    added_by = auth.uid()
    or public.is_study_block_owner(block_id)
  );
