-- Email preferences and a send log for the mail layer (year recap now,
-- weekly digest later). No row means the defaults: year recap on, digest off.
-- Users read and change their own preferences; only the server (service
-- role) writes the send log, which also makes every send idempotent.
create table public.email_prefs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  year_recap boolean not null default true,
  weekly_digest boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.email_prefs enable row level security;
grant select, insert, update on public.email_prefs to authenticated;
revoke all on public.email_prefs from anon;
create policy "read own email prefs" on public.email_prefs for select to authenticated
  using (user_id = (select auth.uid()));
create policy "insert own email prefs" on public.email_prefs for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "update own email prefs" on public.email_prefs for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create table public.email_sends (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('year_recap', 'weekly_digest', 'test')),
  -- '2026' for a year recap, '2026-W52' for a digest, an hour for a test.
  period text not null check (length(period) between 4 and 20),
  sent_at timestamptz not null default now(),
  provider_id text,
  primary key (user_id, kind, period)
);
alter table public.email_sends enable row level security;
grant select on public.email_sends to authenticated;
revoke all on public.email_sends from anon;
create policy "read own email sends" on public.email_sends for select to authenticated
  using (user_id = (select auth.uid()));
