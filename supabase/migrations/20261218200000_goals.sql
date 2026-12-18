-- Yearly finishing goals: "finish 24 games in 2027", or a total across
-- everything (scope 'all'). Progress is counted from completions, so nothing
-- else is stored. Owner-only.
create table public.goals (
  user_id uuid not null references auth.users(id) on delete cascade,
  year integer not null check (year between 2000 and 2100),
  scope text not null check (scope in ('all', 'game', 'movie', 'series', 'anime')),
  target integer not null check (target between 1 and 10000),
  updated_at timestamptz not null default now(),
  primary key (user_id, year, scope)
);
alter table public.goals enable row level security;
grant select, insert, update, delete on public.goals to authenticated;
revoke all on public.goals from anon;
create policy "read own goals" on public.goals for select to authenticated
  using (user_id = (select auth.uid()));
create policy "insert own goals" on public.goals for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "update own goals" on public.goals for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "delete own goals" on public.goals for delete to authenticated
  using (user_id = (select auth.uid()));
