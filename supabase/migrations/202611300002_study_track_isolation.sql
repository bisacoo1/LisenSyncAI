alter table public.review_materials
  add column if not exists study_track text;

alter table public.flashcards
  add column if not exists study_track text;

alter table public.practice_items
  add column if not exists study_track text;

alter table public.attempts
  add column if not exists study_track text;

update public.review_materials m
set study_track = coalesce(p.track, 'board')
from public.profiles p
where p.id = m.user_id
  and m.study_track is null;

update public.flashcards c
set study_track = coalesce(m.study_track, p.track, 'board')
from public.review_materials m, public.profiles p
where m.id = c.material_id
  and p.id = c.user_id
  and c.study_track is null;

update public.flashcards c
set study_track = coalesce(p.track, 'board')
from public.profiles p
where p.id = c.user_id
  and c.study_track is null;

update public.practice_items i
set study_track = coalesce(m.study_track, p.track, 'board')
from public.review_materials m, public.profiles p
where m.id = i.material_id
  and p.id = i.user_id
  and i.study_track is null;

update public.practice_items i
set study_track = coalesce(p.track, 'board')
from public.profiles p
where p.id = i.user_id
  and i.study_track is null;

update public.attempts a
set study_track = coalesce(i.study_track, p.track, 'board')
from public.practice_items i, public.profiles p
where i.id = a.practice_item_id
  and p.id = a.user_id
  and a.study_track is null;

update public.attempts a
set study_track = coalesce(p.track, 'board')
from public.profiles p
where p.id = a.user_id
  and a.study_track is null;

alter table public.review_materials
  alter column study_track set default 'board',
  alter column study_track set not null;

alter table public.flashcards
  alter column study_track set default 'board',
  alter column study_track set not null;

alter table public.practice_items
  alter column study_track set default 'board',
  alter column study_track set not null;

alter table public.attempts
  alter column study_track set default 'board',
  alter column study_track set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'review_materials_study_track_check'
  ) then
    alter table public.review_materials
      add constraint review_materials_study_track_check
      check (study_track in ('course', 'board'));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'flashcards_study_track_check'
  ) then
    alter table public.flashcards
      add constraint flashcards_study_track_check
      check (study_track in ('course', 'board'));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'practice_items_study_track_check'
  ) then
    alter table public.practice_items
      add constraint practice_items_study_track_check
      check (study_track in ('course', 'board'));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'attempts_study_track_check'
  ) then
    alter table public.attempts
      add constraint attempts_study_track_check
      check (study_track in ('course', 'board'));
  end if;
end $$;

create index if not exists idx_review_materials_study_track
  on public.review_materials(user_id, study_track);
create index if not exists idx_flashcards_study_track
  on public.flashcards(user_id, study_track);
create index if not exists idx_practice_items_study_track
  on public.practice_items(user_id, study_track);
create index if not exists idx_attempts_study_track
  on public.attempts(user_id, study_track);

create or replace function public.enforce_attempt_study_track()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.practice_item_id is not null then
    select i.study_track
      into new.study_track
    from public.practice_items i
    where i.id = new.practice_item_id;
  end if;

  if new.study_track is null then
    select p.track
      into new.study_track
    from public.profiles p
    where p.id = new.user_id;
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_attempt_study_track on public.attempts;
create trigger enforce_attempt_study_track
before insert or update of practice_item_id, user_id
on public.attempts
for each row
execute function public.enforce_attempt_study_track();

create or replace function public.inherit_material_study_track()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.material_id is not null then
    select m.study_track
      into new.study_track
    from public.review_materials m
    where m.id = new.material_id;
  end if;
  return new;
end;
$$;

drop trigger if exists inherit_flashcard_study_track on public.flashcards;
create trigger inherit_flashcard_study_track
before insert or update of material_id
on public.flashcards
for each row
execute function public.inherit_material_study_track();

drop trigger if exists inherit_practice_item_study_track on public.practice_items;
create trigger inherit_practice_item_study_track
before insert or update of material_id
on public.practice_items
for each row
execute function public.inherit_material_study_track();
