-- Auto-pause: when a Steam game in Playing hasn't been played (on Steam, and
-- hasn't been touched in Backlog) for this many days, the sync moves it to
-- Paused. 14 or 30; null turns it off. On by default at a month.
alter table public.steam_links
  add column pause_after_days smallint default 30 check (pause_after_days in (14, 30));
