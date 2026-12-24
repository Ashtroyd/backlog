-- Ratings and notes for single episodes and whole seasons of a series or
-- anime. kind says which: key is the episode's ordinal (1, 2, 3… across the
-- whole show) or the season number. Owner-only, like the watch logs.
create table public.episode_ratings (
  item_id uuid not null references public.items(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('episode', 'season')),
  key integer not null check (key between 0 and 100000),
  rating numeric(2,1) check (rating >= 0.5 and rating <= 5 and rating * 2 = floor(rating * 2)),
  note text check (char_length(note) <= 1000),
  updated_at timestamptz not null default now(),
  primary key (item_id, kind, key),
  -- An empty row means "nothing to say"; the client deletes it instead.
  check (rating is not null or note is not null)
);
create index episode_ratings_owner_idx on public.episode_ratings(user_id);
alter table public.episode_ratings enable row level security;
grant select, insert, update, delete on public.episode_ratings to authenticated;
revoke all on public.episode_ratings from anon;
create policy "read own episode ratings" on public.episode_ratings for select to authenticated
  using (user_id = (select auth.uid()));
create policy "insert own episode ratings" on public.episode_ratings for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (
    select 1 from public.items where items.id = item_id and items.user_id = (select auth.uid())
      and items.media_type in ('series', 'anime')
  ));
create policy "update own episode ratings" on public.episode_ratings for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (
    select 1 from public.items where items.id = item_id and items.user_id = (select auth.uid())
      and items.media_type in ('series', 'anime')
  ));
create policy "delete own episode ratings" on public.episode_ratings for delete to authenticated
  using (user_id = (select auth.uid()));
