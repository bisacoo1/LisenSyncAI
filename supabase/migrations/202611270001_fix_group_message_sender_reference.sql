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

revoke all on function public.send_study_group_message(uuid, text) from public, anon, authenticated;
grant execute on function public.send_study_group_message(uuid, text) to authenticated;
