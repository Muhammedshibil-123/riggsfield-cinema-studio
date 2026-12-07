begin;
create table public.story_references (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  project_id uuid,
  name text not null check (length(trim(name)) between 1 and 160),
  category text not null check (category in ('character','prop','location','frame')),
  url text not null check (url like 'https://%'),
  foreign key (user_id, project_id) references public.projects(user_id,id) on delete cascade
);
create index story_references_owner on public.story_references(user_id, project_id);
alter table public.story_references enable row level security;
create policy "own references" on public.story_references for all to authenticated
using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, delete on public.story_references to authenticated, service_role;
commit;
