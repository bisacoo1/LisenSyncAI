-- Citation text belongs to the learner's private source material. These fields
-- deliberately default to NULL: legacy questions are not retroactively verified.
alter table public.review_materials
  add column if not exists source_sections jsonb
  check (source_sections is null or jsonb_typeof(source_sections) = 'array');

alter table public.practice_items
  add column if not exists source_citations jsonb
  check (source_citations is null or jsonb_typeof(source_citations) = 'array');

-- Editing a question invalidates its old evidence. This also protects edits made
-- through the existing update_review_practice_item RPC, not just this UI.
create or replace function public.clear_edited_question_sources()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.question is distinct from old.question
     or new.answer is distinct from old.answer
     or new.rationale is distinct from old.rationale
     or new.material_id is distinct from old.material_id then
    new.source_citations := null;
  end if;
  return new;
end;
$$;

create trigger clear_edited_question_sources
before update on public.practice_items
for each row execute function public.clear_edited_question_sources();

-- share_reviewer_with_friend uses an explicit column allowlist (migration
-- 202611300004). Do NOT add source_sections or source_citations to that copy:
-- uploaded files, extracted text, and supporting quotes must remain private.
