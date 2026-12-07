-- Security and performance hardening.
-- Applied to production on 2026-07-17 (as version 20260717150856) but never
-- committed; recovered verbatim from the live migration history so a fresh
-- database gets private.are_friends, which later migrations depend on.

-- 1. Move citext out of the public schema (unused by any table column; purely hygiene)
create schema if not exists extensions;
alter extension citext set schema extensions;

-- 2. Move internal-only SECURITY DEFINER helpers out of the PostgREST-exposed
--    public schema so they can't be invoked directly via /rest/v1/rpc/*.
--    They stay fully usable inside RLS policies/triggers, which reference
--    functions by resolved OID, not through the REST API.
create schema if not exists private;

create or replace function private.are_friends(a uuid, b uuid)
returns boolean
language sql
stable security definer
set search_path = 'public'
as $$
  select exists (
    select 1 from public.friendships
    where status = 'accepted'
      and ((requester_id = a and addressee_id = b)
        or (requester_id = b and addressee_id = a))
  );
$$;

create or replace function private.can_see_item(item uuid, viewer uuid)
returns boolean
language sql
stable security definer
set search_path = 'public'
as $$
  select exists (select 1 from public.items i where i.id = item
    and (i.user_id = viewer or (not i.is_private and private.are_friends(viewer, i.user_id))));
$$;

create or replace function private.notify_on_review_comment()
returns trigger
language plpgsql
security definer
set search_path = 'public'
as $$
declare owner_id uuid;
begin
  select user_id into owner_id from public.items where id = new.item_id;
  if owner_id is not null and owner_id <> new.author_id then
    insert into public.notifications (recipient_id, actor_id, type, item_id, comment_id)
    values (owner_id, new.author_id, 'review_comment', new.item_id, new.id);
  end if;
  return new;
end; $$;

-- Repoint the trigger and every policy that used the old public.* functions.
drop trigger if exists review_comment_notify on public.review_comments;
create trigger review_comment_notify
  after insert on public.review_comments
  for each row execute function private.notify_on_review_comment();

drop policy if exists "send message to a friend" on public.messages;
create policy "send message to a friend" on public.messages
  for insert
  with check (sender_id = (select auth.uid()) and private.are_friends((select auth.uid()), recipient_id));

drop policy if exists "comments readable by item viewers" on public.review_comments;
create policy "comments readable by item viewers" on public.review_comments
  for select
  using (private.can_see_item(item_id, (select auth.uid())));

drop policy if exists "comment as self on visible item" on public.review_comments;
create policy "comment as self on visible item" on public.review_comments
  for insert
  with check (author_id = (select auth.uid()) and private.can_see_item(item_id, (select auth.uid())));

-- 3. While repointing "items selectable by friends", also fold it into
--    "items selectable by owner" so there's a single permissive SELECT
--    policy per role/action instead of two evaluated on every query.
drop policy if exists "items selectable by friends" on public.items;
drop policy if exists "items selectable by owner" on public.items;
create policy "items selectable by owner or friends" on public.items
  for select
  using (
    (select auth.uid()) = user_id
    or (not is_private and private.are_friends((select auth.uid()), user_id))
  );

-- Now nothing references the old public-schema functions; drop them.
drop function if exists public.notify_on_review_comment() cascade;
drop function if exists public.can_see_item(uuid, uuid) cascade;
drop function if exists public.are_friends(uuid, uuid) cascade;

-- 4. Covering indexes for foreign keys flagged by the performance advisor.
create index if not exists notifications_actor_id_idx on public.notifications (actor_id);
create index if not exists notifications_comment_id_idx on public.notifications (comment_id);
create index if not exists notifications_item_id_idx on public.notifications (item_id);
create index if not exists push_subscriptions_user_id_idx on public.push_subscriptions (user_id);
create index if not exists review_comments_author_id_idx on public.review_comments (author_id);

-- 5. Drop the avatars bucket's storage.objects SELECT policy: the app only
--    ever reads avatars via storage.getPublicUrl(), which Supabase serves
--    from the public-bucket endpoint without consulting this RLS policy at
--    all. The policy's only live effect was letting any client list the
--    entire bucket's contents, which the app doesn't need.
drop policy if exists "avatar images publicly readable" on storage.objects;
