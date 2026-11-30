drop policy if exists practice_sessions_select_own on public.practice_sessions;
create policy practice_sessions_select_own on public.practice_sessions
  for select using (auth.uid() = user_id);
grant select on public.practice_sessions to authenticated;

drop policy if exists reviewer_shares_select_own on public.reviewer_shares;
create policy reviewer_shares_select_own on public.reviewer_shares
  for select using (auth.uid() = sender_id);
grant select on public.reviewer_shares to authenticated;
