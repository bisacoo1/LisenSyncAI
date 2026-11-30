create table if not exists public.study_blocks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 2 and 80),
  created_at timestamptz not null default now()
);

create table if not exists public.study_block_members (
  block_id uuid not null references public.study_blocks(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','member')),
  joined_at timestamptz not null default now(),
  primary key (block_id, user_id)
);

create table if not exists public.study_block_reviewers (
  id uuid primary key default gen_random_uuid(),
  block_id uuid not null references public.study_blocks(id) on delete cascade,
  material_id uuid not null references public.review_materials(id) on delete cascade,
  added_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (block_id, material_id)
);

alter table public.study_blocks enable row level security;
alter table public.study_block_members enable row level security;
alter table public.study_block_reviewers enable row level security;

create policy study_blocks_member_select on public.study_blocks
  for select using (exists (
    select 1 from public.study_block_members m
    where m.block_id = id and m.user_id = auth.uid()
  ));

create policy study_blocks_owner_insert on public.study_blocks
  for insert with check (owner_id = auth.uid());

create policy study_blocks_owner_update on public.study_blocks
  for update using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy study_block_members_member_select on public.study_block_members
  for select using (exists (
    select 1 from public.study_block_members m
    where m.block_id = block_id and m.user_id = auth.uid()
  ));

create policy study_block_members_owner_insert on public.study_block_members
  for insert with check (exists (
    select 1 from public.study_blocks b
    where b.id = block_id and b.owner_id = auth.uid()
  ));

create policy study_block_members_owner_delete on public.study_block_members
  for delete using (exists (
    select 1 from public.study_blocks b
    where b.id = block_id and b.owner_id = auth.uid()
  ));

create policy study_block_reviewers_member_select on public.study_block_reviewers
  for select using (exists (
    select 1 from public.study_block_members m
    where m.block_id = block_id and m.user_id = auth.uid()
  ));

create policy study_block_reviewers_member_insert on public.study_block_reviewers
  for insert with check (
    added_by = auth.uid()
    and exists (
      select 1 from public.study_block_members m
      where m.block_id = block_id and m.user_id = auth.uid()
    )
  );

create policy study_block_reviewers_member_delete on public.study_block_reviewers
  for delete using (exists (
    select 1 from public.study_block_members m
    where m.block_id = block_id and m.user_id = auth.uid()
  ));
