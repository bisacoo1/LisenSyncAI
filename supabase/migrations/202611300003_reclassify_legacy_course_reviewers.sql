update public.review_materials m
set study_track = 'course'
where lower(btrim(m.subject)) not in (
    'pharmaceutical chemistry',
    'pharmacognosy',
    'practice of pharmacy',
    'pharmacology-pharmacokinetics',
    'pharmaceutics',
    'quality assurance/quality control'
  )
  or exists (
    select 1
    from public.practice_items i
    where i.material_id = m.id
      and i.user_id = m.user_id
      and i.type in ('enumeration', 'identification')
  );

update public.flashcards c
set study_track = m.study_track
from public.review_materials m
where m.id = c.material_id
  and m.user_id = c.user_id
  and c.study_track is distinct from m.study_track;

update public.practice_items i
set study_track = m.study_track
from public.review_materials m
where m.id = i.material_id
  and m.user_id = i.user_id
  and i.study_track is distinct from m.study_track;

update public.attempts a
set study_track = i.study_track
from public.practice_items i
where i.id = a.practice_item_id
  and i.user_id = a.user_id
  and a.study_track is distinct from i.study_track;
