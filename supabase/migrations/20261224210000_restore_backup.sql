-- Restores a backup in one go. The browser works out what to change
-- (planRestore in src/lib/backup.ts) and sends it here in one call, which is
-- one transaction: every change is saved, or none is.
-- Adds one function and touches no data. Safe to run again.
--
-- It runs as the caller, so row level security still applies. The owner is
-- always auth.uid(): the plan's own user_id must match it, and one on a row is
-- ignored, as is any column not named below. Statements work on whole sets to stay inside the 8 second
-- limit, and every update and delete has a "where" (the live project insists).
create or replace function public.restore_backup(p_plan jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_key text;
  v_titles uuid[];
  v_locked integer;
  v_updated integer;
  v_added integer;
  v_sessions integer;
  v_removed integer;
begin
  if v_uid is null then
    raise exception 'Sign in to restore a backup.' using errcode = '42501';
  end if;
  if p_plan is null or jsonb_typeof(p_plan) <> 'object' then
    raise exception 'The restore plan must be an object.' using errcode = '22023';
  end if;
  -- The plan was made from one account's library. If another tab has since
  -- signed in to a different account, it must not be written there.
  if p_plan ->> 'user_id' is distinct from v_uid::text then
    raise exception 'You''re signed in to a different account now.';
  end if;
  foreach v_key in array array['park', 'update', 'insert', 'sessions', 'diary_entries',
    'episode_ratings', 'clear_top_picks', 'top_picks', 'notes', 'remove'] loop
    if jsonb_typeof(p_plan -> v_key) is distinct from 'array' then
      raise exception 'The restore plan needs a list called "%".', v_key using errcode = '22023';
    end if;
  end loop;
  if exists (
    select 1 from jsonb_array_elements(p_plan -> 'update') as u(patch)
    group by u.patch ->> 'id' having count(*) > 1
  ) then
    raise exception 'The restore plan changes a title twice.' using errcode = '22023';
  end if;

  -- Every title the plan relies on, apart from the ones it adds, must still
  -- be here and be the caller's. Locking them, always in the same order,
  -- keeps another tab from changing them until this ends.
  select coalesce(array_agg(t.id), '{}') into v_titles from (
    select r.id from jsonb_to_recordset((p_plan -> 'park') || (p_plan -> 'update')) as r(id uuid)
    union select r.id::uuid from jsonb_array_elements_text(p_plan -> 'remove') as r(id)
    union (
      select r.item_id from jsonb_to_recordset(
        (p_plan -> 'sessions') || (p_plan -> 'diary_entries') || (p_plan -> 'episode_ratings')
        || (p_plan -> 'top_picks') || (p_plan -> 'notes')) as r(item_id uuid)
      except select r.id from jsonb_to_recordset(p_plan -> 'insert') as r(id uuid)
    )
  ) t;
  select count(*) into v_locked from (
    select i.id from public.items i
    where i.user_id = v_uid and i.id = any (v_titles)
    order by i.id for update
  ) l;
  if v_locked <> cardinality(v_titles) then
    raise exception 'A title changed on another device while restoring.';
  end if;

  -- Rows are checked against the unique keys one at a time, so titles that
  -- swap an external id or a favourite let go of the old one first.
  update public.items i
  set external_id = p.patch ->> 'external_id', is_favorite = false
  from jsonb_to_recordset(p_plan -> 'park') as p(id uuid, patch jsonb)
  where i.id = p.id and i.user_id = v_uid;

  -- jsonb_populate_record starts from the title as it is now, so a column the
  -- patch leaves out keeps its value and one set to null becomes null.
  update public.items i
  set media_type = n.media_type, external_id = n.external_id, title = n.title,
    cover_url = n.cover_url, release_year = n.release_year, genres = n.genres, meta = n.meta,
    status = n.status, rating = n.rating, review = n.review, updated_at = n.updated_at,
    completed_at = n.completed_at, is_private = n.is_private, started_at = n.started_at,
    is_favorite = n.is_favorite, progress = n.progress, hours_played = n.hours_played,
    pinned_at = n.pinned_at, live_service = n.live_service, current_thoughts = n.current_thoughts
  from jsonb_to_recordset(p_plan -> 'update') as p(id uuid, patch jsonb)
    join public.items old on old.id = p.id and old.user_id = v_uid
    cross join lateral jsonb_populate_record(old, p.patch) as n
  where i.id = p.id and i.user_id = v_uid;
  get diagnostics v_updated = row_count;

  insert into public.items (id, user_id, media_type, external_id, title, cover_url, release_year,
    genres, meta, status, rating, review, created_at, updated_at, completed_at, is_private,
    started_at, is_favorite, progress, hours_played, pinned_at, live_service, current_thoughts)
  select r.id, v_uid, r.media_type, r.external_id, r.title, r.cover_url, r.release_year,
    r.genres, r.meta, r.status, r.rating, r.review, r.created_at, r.updated_at, r.completed_at, r.is_private,
    r.started_at, r.is_favorite, r.progress, r.hours_played, r.pinned_at, r.live_service, r.current_thoughts
  from jsonb_populate_recordset(null::public.items, p_plan -> 'insert') as r;
  get diagnostics v_added = row_count;

  -- Two restores can overlap (the first one's answer was lost, so it was
  -- started again). The second waits at the lock above with a plan made
  -- before the first finished, so skip logs that have arrived since.
  insert into public.episode_watch_sessions (id, item_id, user_id, watched_on, episodes, is_rewatch,
    progress_before, progress_after, status_before, started_at_before, created_at)
  select r.id, r.item_id, v_uid, r.watched_on, r.episodes, r.is_rewatch,
    r.progress_before, r.progress_after, r.status_before, r.started_at_before, r.created_at
  from jsonb_populate_recordset(null::public.episode_watch_sessions, p_plan -> 'sessions') as r
  where not exists (
    select 1 from public.episode_watch_sessions s
    where s.item_id = r.item_id and s.user_id = v_uid and s.created_at = r.created_at
      and s.watched_on = r.watched_on and s.episodes = r.episodes and s.is_rewatch = r.is_rewatch
      and s.progress_before = r.progress_before and s.progress_after = r.progress_after
  );
  get diagnostics v_sessions = row_count;

  insert into public.diary_entries (id, item_id, user_id, logged_on, minutes, rating, note,
    is_rewatch, finished, created_at)
  select r.id, r.item_id, v_uid, r.logged_on, r.minutes, r.rating, r.note,
    r.is_rewatch, r.finished, r.created_at
  from jsonb_populate_recordset(null::public.diary_entries, p_plan -> 'diary_entries') as r
  where not exists (
    select 1 from public.diary_entries d
    where d.item_id = r.item_id and d.user_id = v_uid and d.created_at = r.created_at
      and d.logged_on = r.logged_on and d.is_rewatch = r.is_rewatch and d.finished = r.finished
      and d.minutes is not distinct from r.minutes and d.rating is not distinct from r.rating
      and d.note is not distinct from r.note
  );

  insert into public.episode_ratings (item_id, user_id, kind, key, rating, note, updated_at)
  select r.item_id, v_uid, r.kind, r.key, r.rating, r.note, r.updated_at
  from jsonb_populate_recordset(null::public.episode_ratings, p_plan -> 'episode_ratings') as r;

  delete from public.top_picks t
  using jsonb_array_elements_text(p_plan -> 'clear_top_picks') as c(id)
  where t.id = c.id::uuid and t.user_id = v_uid;

  insert into public.top_picks (id, item_id, user_id, month, position, created_at)
  select r.id, r.item_id, v_uid, r.month, r.position, r.created_at
  from jsonb_populate_recordset(null::public.top_picks, p_plan -> 'top_picks') as r;

  insert into public.item_notes (item_id, user_id, notes)
  select r.item_id, v_uid, r.notes
  from jsonb_to_recordset(p_plan -> 'notes') as r(item_id uuid, notes text)
  on conflict (item_id) do update set notes = excluded.notes, updated_at = now();

  -- Last: titles the file lacks, with everything tied to them.
  delete from public.items i
  using jsonb_array_elements_text(p_plan -> 'remove') as r(id)
  where i.id = r.id::uuid and i.user_id = v_uid;
  get diagnostics v_removed = row_count;

  return jsonb_build_object(
    'updated', v_updated, 'added', v_added, 'sessions', v_sessions, 'removed', v_removed);
end;
$$;

-- service_role has nobody signed in, so it has no use for this either.
revoke execute on function public.restore_backup(jsonb) from public, anon, service_role;
grant execute on function public.restore_backup(jsonb) to authenticated;
