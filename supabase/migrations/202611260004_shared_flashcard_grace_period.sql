create or replace function public.initialize_shared_flashcard_schedule()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.flashcards c
  set ease_factor = 2.5,
      interval_minutes = 0,
      repetitions = 0,
      next_review_at = now() + interval '1 day',
      last_reviewed_at = null,
      last_quality = null
  where c.user_id = new.recipient_id
    and c.material_id = new.recipient_material_id;

  return new;
end;
$$;

revoke all on function public.initialize_shared_flashcard_schedule() from PUBLIC, anon, authenticated;

drop trigger if exists reviewer_shares_initialize_flashcard_schedule on public.reviewer_shares;
create trigger reviewer_shares_initialize_flashcard_schedule
after insert on public.reviewer_shares
for each row execute function public.initialize_shared_flashcard_schedule();

update public.flashcards c
set ease_factor = 2.5,
    interval_minutes = 0,
    repetitions = 0,
    next_review_at = greatest(s.created_at + interval '1 day', now() + interval '1 day'),
    last_reviewed_at = null,
    last_quality = null
from public.reviewer_shares s
where c.user_id = s.recipient_id
  and c.material_id = s.recipient_material_id
  and c.last_reviewed_at is null;
