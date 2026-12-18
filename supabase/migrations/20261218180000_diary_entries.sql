-- A dated log for any title: a film watched (or rewatched), a game session,
-- the day something was finished. Episodes keep their own sessions table;
-- the diary page reads both. Owner-only, like episode sessions.
create table public.diary_entries (
  id uuid primary key,
  item_id uuid not null references public.items(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  logged_on date not null,
  minutes integer check (minutes between 1 and 1440),
  rating numeric(2,1) check (rating >= 0.5 and rating <= 5 and rating * 2 = floor(rating * 2)),
  note text check (char_length(note) <= 2000),
  is_rewatch boolean not null default false,
  finished boolean not null default false,
  created_at timestamptz not null default clock_timestamp()
);
create index diary_entries_owner_day_idx on public.diary_entries(user_id, logged_on desc);
create index diary_entries_item_idx on public.diary_entries(item_id);
alter table public.diary_entries enable row level security;
grant select, insert, delete on public.diary_entries to authenticated;
revoke all on public.diary_entries from anon;
create policy "read own diary" on public.diary_entries for select to authenticated
  using (user_id = (select auth.uid()));
create policy "insert own diary" on public.diary_entries for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (
    select 1 from public.items where items.id = item_id and items.user_id = (select auth.uid())
  ));
create policy "delete own diary" on public.diary_entries for delete to authenticated
  using (user_id = (select auth.uid()));

-- Writes the entry and moves the title along in one step: a session adds its
-- time to hours played and starts a waiting title; "finished" completes it
-- on that day; a rating becomes the title's current rating. The request id
-- (the entry's id) makes a retried request harmless.
create function public.log_diary_entry(
  p_request_id uuid, p_item_id uuid, p_logged_on date,
  p_minutes integer default null, p_rating numeric default null, p_note text default null,
  p_rewatch boolean default false, p_finished boolean default false
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_item public.items%rowtype;
begin
  select * into v_item from public.items where id = p_item_id and user_id = (select auth.uid()) for update;
  if not found then raise exception 'Title unavailable.'; end if;
  if exists (select 1 from public.diary_entries where id = p_request_id) then
    return to_jsonb(v_item);
  end if;
  if p_logged_on > current_date + 1 then raise exception 'Choose a date that isn''t in the future.'; end if;
  insert into public.diary_entries(id, item_id, user_id, logged_on, minutes, rating, note, is_rewatch, finished)
  values (p_request_id, p_item_id, (select auth.uid()), p_logged_on, p_minutes, p_rating,
          nullif(btrim(p_note), ''), p_rewatch, p_finished);
  update public.items set
    hours_played = case when p_minutes is not null and media_type = 'game'
      then round(coalesce(hours_played, 0) + p_minutes / 60.0, 1) else hours_played end,
    status = case
      when p_finished and not p_rewatch then 'completed'::public.item_status
      when status = 'backlog' and not p_rewatch then 'in_progress'::public.item_status
      else status end,
    completed_at = case
      when p_finished and not p_rewatch and status <> 'completed' then (p_logged_on + time '12:00') at time zone 'UTC'
      else completed_at end,
    started_at = case when not p_rewatch then coalesce(started_at, p_logged_on) else started_at end,
    rating = coalesce(p_rating, rating),
    updated_at = now()
  where id = p_item_id
  returning * into v_item;
  return to_jsonb(v_item);
end;
$$;
revoke execute on function public.log_diary_entry(uuid, uuid, date, integer, numeric, text, boolean, boolean) from public, anon;
grant execute on function public.log_diary_entry(uuid, uuid, date, integer, numeric, text, boolean, boolean) to authenticated;
