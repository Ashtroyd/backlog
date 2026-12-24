-- Private notes live in their own owner-only table, one row per title that
-- has any. items.notes stays as a column because installed copies of the app
-- still send it, but it is always empty: a trigger moves whatever arrives.
-- Safe to run again.

-- Give up rather than queue behind a busy library and hold everyone else up.
-- Ends with the transaction. Outside one it only warns and does nothing, so
-- the move at the end, which locks for longest, sets its own as well.
set local lock_timeout = '5s';

create table if not exists public.item_notes (
  item_id uuid primary key references public.items(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  -- Nothing to say means no row; the client deletes it instead.
  notes text not null check (notes ~ '\S'),
  updated_at timestamptz not null default now()
);
create index if not exists item_notes_owner_idx on public.item_notes(user_id);

alter table public.item_notes enable row level security;
revoke all on public.item_notes from public, anon, authenticated;
grant select, insert, update, delete on public.item_notes to authenticated, service_role;

drop policy if exists "read own item notes" on public.item_notes;
create policy "read own item notes" on public.item_notes for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists "insert own item notes" on public.item_notes;
create policy "insert own item notes" on public.item_notes for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (
    select 1 from public.items where items.id = item_id and items.user_id = (select auth.uid())
  ));
drop policy if exists "update own item notes" on public.item_notes;
create policy "update own item notes" on public.item_notes for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (
    select 1 from public.items where items.id = item_id and items.user_id = (select auth.uid())
  ));
drop policy if exists "delete own item notes" on public.item_notes;
create policy "delete own item notes" on public.item_notes for delete to authenticated
  using (user_id = (select auth.uid()));

-- Runs after the items row exists, so the foreign key holds and a row skipped
-- by "on conflict do nothing" never gets here. Everything happens inside the
-- caller's statement: either the note is moved and the column is empty again,
-- or the whole statement fails. It runs as the caller, under their policies.
create schema if not exists private;
create or replace function private.move_item_notes()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if new.notes ~ '\S' then
    insert into public.item_notes as saved (item_id, user_id, notes)
    values (new.id, new.user_id, new.notes)
    -- An older copy of the app may not have the saved note on screen, so text
    -- from it is added to what's there and never replaces it.
    on conflict (item_id) do update set
      notes = case
        when position(excluded.notes in saved.notes) > 0 then saved.notes
        when position(saved.notes in excluded.notes) > 0 then excluded.notes
        else saved.notes || E'\n\n' || excluded.notes end,
      updated_at = now();
  end if;
  update public.items set notes = null where id = new.id;
  if not found then raise exception 'Could not save these notes.'; end if;
  return null;
end;
$$;
revoke execute on function private.move_item_notes() from public, anon, authenticated;

drop trigger if exists move_item_notes on public.items;
create trigger move_item_notes after insert or update on public.items
  for each row when (new.notes is not null)
  execute function private.move_item_notes();

comment on column public.items.notes is 'Always null. Notes live in public.item_notes.';

-- Move what's already there, all or nothing. updated_at is left alone so no
-- title looks recently changed.
do $$
declare
  v_expected bigint;
  v_copied bigint;
begin
  perform set_config('lock_timeout', '5s', true);
  lock table public.items in share row exclusive mode;
  select count(*) into v_expected from public.items where notes ~ '\S';
  insert into public.item_notes (item_id, user_id, notes, updated_at)
    select id, user_id, notes, updated_at from public.items where notes ~ '\S'
    on conflict (item_id) do nothing;
  select count(*) into v_copied
    from public.items i join public.item_notes n
      on n.item_id = i.id and n.user_id = i.user_id and n.notes = i.notes
    where i.notes ~ '\S';
  if v_copied <> v_expected then
    raise exception 'Notes not moved: % of % copied exactly.', v_copied, v_expected;
  end if;
  update public.items set notes = null where notes is not null;
end;
$$;
