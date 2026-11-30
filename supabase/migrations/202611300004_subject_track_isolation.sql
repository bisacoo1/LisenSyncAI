alter table public.user_subjects
  add column if not exists study_track text;

update public.user_subjects s
set study_track = 'course'
where lower(btrim(s.name)) = 'general'
  or exists (
    select 1
    from public.review_materials m
    where m.user_id = s.user_id
      and m.study_track = 'course'
      and (
        m.subject_folder_id = s.id
        or (m.subject_folder_id is null and m.subject = s.name)
      )
  );

update public.user_subjects s
set study_track = coalesce(p.track, 'board')
from public.profiles p
where p.id = s.user_id
  and s.study_track is null;

update public.user_subjects
set study_track = 'board'
where study_track is null;

alter table public.user_subjects
  alter column study_track set default 'board',
  alter column study_track set not null;

alter table public.user_subjects
  drop constraint if exists user_subjects_user_id_name_key;

create unique index if not exists user_subjects_user_id_name_study_track_key
  on public.user_subjects(user_id, name, study_track);
create index if not exists idx_user_subjects_user_track
  on public.user_subjects(user_id, study_track);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'user_subjects_study_track_check'
  ) then
    alter table public.user_subjects
      add constraint user_subjects_study_track_check
      check (study_track in ('course', 'board'));
  end if;
end $$;

insert into public.user_subjects(user_id, name, study_track)
select distinct m.user_id, original_folder.name, m.study_track
from public.review_materials m, public.user_subjects original_folder
where original_folder.id = m.subject_folder_id
  and original_folder.user_id = m.user_id
  and original_folder.study_track <> m.study_track
on conflict (user_id, name, study_track) do nothing;

update public.review_materials m
set subject_folder_id = matching_folder.id
from public.user_subjects original_folder, public.user_subjects matching_folder
where original_folder.id = m.subject_folder_id
  and original_folder.user_id = m.user_id
  and matching_folder.user_id = m.user_id
  and matching_folder.name = original_folder.name
  and matching_folder.study_track = m.study_track
  and original_folder.study_track <> m.study_track;

create or replace function public.move_review_material_to_folder(p_material_id uuid, p_folder_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_material_track text;
begin
  if v_user_id is null then raise exception 'Authentication is required.'; end if;

  select m.study_track into v_material_track
  from public.review_materials m
  where m.id = p_material_id and m.user_id = v_user_id;
  if not found then raise exception 'Reviewer not found.'; end if;

  if not exists (
    select 1 from public.user_subjects s
    where s.id = p_folder_id and s.user_id = v_user_id
      and s.study_track = v_material_track
  ) then raise exception 'Subject folder not found.'; end if;

  update public.review_materials m
  set subject_folder_id = p_folder_id
  where m.id = p_material_id and m.user_id = v_user_id;
end;
$$;

create or replace function public.delete_subject_folder_contents(p_folder_id uuid)
returns text[]
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_folder_name text;
  v_study_track text;
  v_material_ids uuid[];
  v_file_uris text[];
begin
  if v_user_id is null then raise exception 'Authentication is required.'; end if;

  select name, study_track into v_folder_name, v_study_track
  from public.user_subjects
  where id = p_folder_id and user_id = v_user_id
  for update;
  if not found then raise exception 'Subject folder not found.'; end if;

  select
    coalesce(array_agg(m.id), array[]::uuid[]),
    coalesce(array_agg(distinct m.file_uri) filter (where m.file_uri is not null), array[]::text[])
  into v_material_ids, v_file_uris
  from public.review_materials m
  where m.user_id = v_user_id
    and m.study_track = v_study_track
    and (m.subject_folder_id = p_folder_id or (m.subject_folder_id is null and m.subject = v_folder_name));

  delete from public.flashcards
  where user_id = v_user_id and material_id = any(v_material_ids);
  delete from public.practice_items
  where user_id = v_user_id and material_id = any(v_material_ids);
  delete from public.review_materials
  where id = any(v_material_ids) and user_id = v_user_id;
  delete from public.user_subjects
  where id = p_folder_id and user_id = v_user_id;

  return v_file_uris;
end;
$$;

create or replace function public.share_reviewer_with_friend(p_material_id uuid, p_friend_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_source public.review_materials%rowtype;
  v_folder_name text;
  v_folder_id uuid;
  v_recipient_material_id uuid;
  v_existing_material_id uuid;
begin
  if v_user_id is null then raise exception 'Authentication is required.'; end if;
  if p_friend_id is null or p_friend_id = v_user_id then raise exception 'Choose a friend to share with.'; end if;
  if not exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and ((f.requester_id = v_user_id and f.addressee_id = p_friend_id)
        or (f.requester_id = p_friend_id and f.addressee_id = v_user_id))
  ) then
    raise exception 'Reviewer sharing is available only between accepted friends.';
  end if;

  select m.* into v_source
  from public.review_materials m
  where m.id = p_material_id and m.user_id = v_user_id
  for update;
  if not found then raise exception 'Reviewer not found.'; end if;
  if not exists (
    select 1 from public.practice_items i
    where i.user_id = v_user_id and i.material_id = v_source.id
  ) and not exists (
    select 1 from public.flashcards c
    where c.user_id = v_user_id and c.material_id = v_source.id
  ) then
    raise exception 'Generate at least one study set before sharing this reviewer.';
  end if;

  select s.recipient_material_id into v_existing_material_id
  from public.reviewer_shares s
  where s.source_material_id = p_material_id and s.recipient_id = p_friend_id;
  if found then return v_existing_material_id; end if;

  select s.name into v_folder_name
  from public.user_subjects s
  where s.id = v_source.subject_folder_id and s.user_id = v_user_id;
  v_folder_name := coalesce(v_folder_name, v_source.subject);

  insert into public.user_subjects(user_id, name, study_track)
  values (p_friend_id, v_folder_name, v_source.study_track)
  on conflict (user_id, name, study_track) do update set name = excluded.name
  returning id into v_folder_id;

  insert into public.review_materials(
    user_id, title, board_program, subject, study_track, subject_folder_id,
    source_filename, file_uri, mime_type, file_size, extracted_text
  ) values (
    p_friend_id, v_source.title, v_source.board_program, v_source.subject, v_source.study_track, v_folder_id,
    null, null, null, null, null
  ) returning id into v_recipient_material_id;

  insert into public.practice_items(
    user_id, material_id, board_program, subject, study_track, type, question, answer, rationale, difficulty
  )
  select p_friend_id, v_recipient_material_id, i.board_program, i.subject,
    i.study_track, i.type, i.question, i.answer, i.rationale, i.difficulty
  from public.practice_items i
  where i.user_id = v_user_id and i.material_id = v_source.id;

  insert into public.flashcards(user_id, material_id, board_program, subject, study_track, front, back)
  select p_friend_id, v_recipient_material_id, c.board_program, c.subject, c.study_track, c.front, c.back
  from public.flashcards c
  where c.user_id = v_user_id and c.material_id = v_source.id;

  insert into public.reviewer_shares(
    sender_id, recipient_id, source_material_id, recipient_material_id
  ) values (
    v_user_id, p_friend_id, v_source.id, v_recipient_material_id
  );

  return v_recipient_material_id;
end;
$$;
