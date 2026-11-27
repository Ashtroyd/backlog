-- Covering index for the item_id foreign key, so deleting a library title
-- doesn't scan episode_watch_sessions to cascade its watch logs.
create index if not exists episode_watch_sessions_item_id_idx on public.episode_watch_sessions(item_id);
