-- Studio Cloud database. Run once in Supabase > SQL Editor.
-- Only text is stored: folders, generation records (prompt, settings, result
-- links), settings, encrypted API keys and hashed MCP tokens. No media files.

-- Folders and projects (a project is a top-level folder).
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  parent_id uuid references public.projects (id) on delete set null,
  color text check (color is null or color ~ '^#[0-9a-fA-F]{6}$'),
  description text check (description is null or char_length(description) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index projects_user_idx on public.projects (user_id);

-- One row per generation request. `urls` holds the provider's result links.
create table public.generations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  request_id text not null,
  provider text not null check (provider in ('higgsfield', 'vivix', 'google')),
  surface text not null check (surface in ('image', 'video')),
  model_id text not null,
  model_label text not null,
  prompt text not null default '' check (char_length(prompt) <= 20000),
  settings jsonb not null default '{}',
  project_id uuid references public.projects (id) on delete set null,
  aspect real not null default 1,
  status text not null default 'running' check (status in ('running', 'completed', 'failed')),
  urls text[] not null default '{}',
  error text,
  source text not null default 'web' check (source in ('web', 'mcp')),
  created_at timestamptz not null default now(),
  trashed_at timestamptz
);
create index generations_user_created_idx on public.generations (user_id, created_at desc);
create index generations_running_idx on public.generations (user_id) where status = 'running';

-- Preferences, per-model defaults, the active model and favourites.
create table public.user_settings (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  preferences jsonb not null default '{}',
  model_settings jsonb not null default '{}',
  active jsonb not null default '{}',
  favorites text[] not null default '{}',
  updated_at timestamptz not null default now()
);

-- Provider keys, AES-GCM encrypted by the Worker. No policies: only the
-- Worker's service-role key can read or write this table.
create table public.api_keys (
  user_id uuid not null references auth.users on delete cascade,
  provider text not null check (provider in ('higgsfield', 'vivix', 'google')),
  ciphertext text not null,
  iv text not null,
  hint text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, provider)
);

-- Personal MCP connector tokens; only a SHA-256 hash is kept.
create table public.mcp_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  name text not null default 'Claude' check (char_length(name) between 1 and 100),
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index mcp_tokens_user_idx on public.mcp_tokens (user_id);

-- Row level security: each signed-in user sees only their own rows.
alter table public.projects enable row level security;
alter table public.generations enable row level security;
alter table public.user_settings enable row level security;
alter table public.api_keys enable row level security;
alter table public.mcp_tokens enable row level security;

create policy "own projects" on public.projects for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own generations" on public.generations for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own settings" on public.user_settings for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "read own mcp tokens" on public.mcp_tokens for select to authenticated
  using (user_id = (select auth.uid()));
create policy "delete own mcp tokens" on public.mcp_tokens for delete to authenticated
  using (user_id = (select auth.uid()));

-- A folder's parent must belong to the same user.
create function public.check_project_parent() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.parent_id is not null and not exists (
    select 1 from public.projects p where p.id = new.parent_id and p.user_id = new.user_id
  ) then
    raise exception 'parent folder not found';
  end if;
  return new;
end $$;
create trigger projects_parent_check before insert or update of parent_id on public.projects
  for each row execute function public.check_project_parent();

-- A generation can only be filed into one of its owner's folders.
create function public.check_generation_project() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.project_id is not null and not exists (
    select 1 from public.projects p where p.id = new.project_id and p.user_id = new.user_id
  ) then
    raise exception 'folder not found';
  end if;
  return new;
end $$;
create trigger generations_project_check before insert or update of project_id on public.generations
  for each row execute function public.check_generation_project();

-- Live updates in every open tab (changes made from Claude show up at once).
alter publication supabase_realtime add table public.projects, public.generations, public.user_settings;

-- Used by the keep-alive job so the free project is not paused.
create function public.ping() returns integer language sql stable as $$ select 1 $$;
