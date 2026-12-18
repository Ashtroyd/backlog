-- Steam playtime sync. steam_links holds the profile someone linked;
-- steam_playtime is the last total seen per game, so each sync can log only
-- what was played since. Both owner-only. The Steam Web API key stays on the
-- server; every write happens as the signed-in user.
create table public.steam_links (
  user_id uuid primary key references auth.users(id) on delete cascade,
  steam_id text not null check (steam_id ~ '^[0-9]{17}$'),
  persona_name text check (char_length(persona_name) <= 64),
  avatar_url text check (char_length(avatar_url) <= 500),
  linked_at timestamptz not null default now(),
  last_synced_at timestamptz,
  last_status text check (last_status in ('ok', 'private', 'failed'))
);
alter table public.steam_links enable row level security;
grant select, insert, update, delete on public.steam_links to authenticated;
revoke all on public.steam_links from anon;
create policy "read own steam link" on public.steam_links for select to authenticated
  using (user_id = (select auth.uid()));
create policy "insert own steam link" on public.steam_links for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "update own steam link" on public.steam_links for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "delete own steam link" on public.steam_links for delete to authenticated
  using (user_id = (select auth.uid()));

create table public.steam_playtime (
  user_id uuid not null references auth.users(id) on delete cascade,
  appid text not null check (appid ~ '^[0-9]{1,10}$'),
  name text not null check (char_length(name) <= 300),
  minutes integer not null check (minutes >= 0),
  last_played timestamptz,
  -- "Not interested" on the Playing on Steam suggestions.
  dismissed boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, appid)
);
create index steam_playtime_recent_idx on public.steam_playtime(user_id, last_played desc);
alter table public.steam_playtime enable row level security;
grant select, insert, update, delete on public.steam_playtime to authenticated;
revoke all on public.steam_playtime from anon;
create policy "read own steam playtime" on public.steam_playtime for select to authenticated
  using (user_id = (select auth.uid()));
create policy "insert own steam playtime" on public.steam_playtime for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "update own steam playtime" on public.steam_playtime for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "delete own steam playtime" on public.steam_playtime for delete to authenticated
  using (user_id = (select auth.uid()));
