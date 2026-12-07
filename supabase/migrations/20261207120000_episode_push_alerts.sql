-- Background new-episode alerts (sent by /api/cron/episode-alerts).
-- Needs push_subscriptions (the progress/notes/pins/push migration). Applied by
-- the migration workflow on main; don't run it against production by hand.

-- Last aired-episode count the sender saw for each tracked title. The first
-- check stores a baseline and sends nothing; later increases notify.
-- Only the server (service role) reads or writes it, so there are no policies.
create table if not exists public.episode_alert_state (
  item_id uuid primary key references public.items (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  aired integer not null check (aired >= 0),
  checked_at timestamptz not null default now()
);
create index if not exists episode_alert_state_user_idx on public.episode_alert_state (user_id);
alter table public.episode_alert_state enable row level security;
revoke all on public.episode_alert_state from anon, authenticated;

-- Lets the sender pick subscriptions per user without scanning the table.
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);
