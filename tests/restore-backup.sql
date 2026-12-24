-- Run with psql against an isolated database that has every migration:
--   psql -v ON_ERROR_STOP=1 -f tests/restore-backup.sql
-- Uses synthetic accounts only. All fixture changes are rolled back.
\set ON_ERROR_STOP on
begin;
insert into auth.users(id) values
 ('11111111-1111-4111-8111-111111111111'), -- owner
 ('22222222-2222-4222-8222-222222222222'), -- accepted friend
 ('44444444-4444-4444-8444-444444444444'); -- stranger
insert into public.friendships(requester_id, addressee_id, status) values
 ('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','accepted');

-- Owner: a1 and a2 will swap ids, a3 is the favourite game, a4 leaves, a5 is only patched.
insert into public.items(id,user_id,media_type,external_id,title,rating,review,is_favorite,progress,created_at,updated_at) values
 ('a0000000-0000-4000-8000-000000000001','11111111-1111-4111-8111-111111111111','series','tv:1','One',null,null,false,3,'2026-01-01','2026-01-01'),
 ('a0000000-0000-4000-8000-000000000002','11111111-1111-4111-8111-111111111111','series','tv:2','Two',null,null,false,null,'2026-01-02','2026-01-02'),
 ('a0000000-0000-4000-8000-000000000003','11111111-1111-4111-8111-111111111111','game','3','Was favourite',null,null,true,null,'2026-01-03','2026-01-03'),
 ('a0000000-0000-4000-8000-000000000004','11111111-1111-4111-8111-111111111111','game','4','Leaving',5,'Bye',false,null,'2026-01-04','2026-01-04'),
 ('a0000000-0000-4000-8000-000000000005','11111111-1111-4111-8111-111111111111','game','5','Patched',4.5,'Keep me',false,7,'2026-01-05','2026-01-05'),
 ('b0000000-0000-4000-8000-000000000001','22222222-2222-4222-8222-222222222222','series','tv:1','Friend title',3,'Friend review',false,2,'2026-01-06','2026-01-06'),
 ('c0000000-0000-4000-8000-000000000001','44444444-4444-4444-8444-444444444444','series','tv:1','Stranger title',2,'Stranger review',false,1,'2026-01-07','2026-01-07');
insert into public.item_notes(item_id,user_id,notes) values
 ('a0000000-0000-4000-8000-000000000001','11111111-1111-4111-8111-111111111111','Mine.'),
 ('a0000000-0000-4000-8000-000000000004','11111111-1111-4111-8111-111111111111','Leaving note.'),
 ('b0000000-0000-4000-8000-000000000001','22222222-2222-4222-8222-222222222222','Friend note.');
insert into public.top_picks(id,user_id,item_id,month,position) values
 ('e0000000-0000-4000-8000-000000000001','11111111-1111-4111-8111-111111111111','a0000000-0000-4000-8000-000000000004','2026-11',1),
 ('e0000000-0000-4000-8000-000000000002','22222222-2222-4222-8222-222222222222','b0000000-0000-4000-8000-000000000001','2026-11',1);
insert into public.episode_ratings(item_id,user_id,kind,key,rating) values
 ('a0000000-0000-4000-8000-000000000001','11111111-1111-4111-8111-111111111111','episode',1,4);
insert into public.episode_ratings(item_id,user_id,kind,key,rating) values
 ('b0000000-0000-4000-8000-000000000001','22222222-2222-4222-8222-222222222222','episode',1,2);
insert into public.episode_watch_sessions(id,item_id,user_id,watched_on,episodes,progress_before,progress_after,status_before) values
 ('d1000000-0000-4000-8000-0000000000bb','b0000000-0000-4000-8000-000000000001','22222222-2222-4222-8222-222222222222','2026-10-01','[{"ordinal":1,"number":1}]',0,1,'backlog');
insert into public.diary_entries(id,item_id,user_id,logged_on) values
 ('d2000000-0000-4000-8000-0000000000bb','b0000000-0000-4000-8000-000000000001','22222222-2222-4222-8222-222222222222','2026-10-01');

-- Every row of every table a restore writes, whoever owns it.
create function pg_temp.snap() returns text language sql security definer set search_path = public as $$
 select md5(concat_ws('#',
  (select string_agg(t::text, '|' order by t.id) from items t),
  (select string_agg(t::text, '|' order by t.item_id) from item_notes t),
  (select string_agg(t::text, '|' order by t.id) from episode_watch_sessions t),
  (select string_agg(t::text, '|' order by t.id) from diary_entries t),
  (select string_agg(t::text, '|' order by t.item_id, t.kind, t.key) from episode_ratings t),
  (select string_agg(t::text, '|' order by t.id) from top_picks t)))
$$;
-- The same, for everyone but the owner.
create function pg_temp.others() returns text language sql security definer set search_path = public as $$
 select md5(concat_ws('#',
  (select string_agg(t::text, '|' order by t::text) from items t where user_id <> '11111111-1111-4111-8111-111111111111'),
  (select string_agg(t::text, '|' order by t::text) from item_notes t where user_id <> '11111111-1111-4111-8111-111111111111'),
  (select string_agg(t::text, '|' order by t::text) from episode_watch_sessions t where user_id <> '11111111-1111-4111-8111-111111111111'),
  (select string_agg(t::text, '|' order by t::text) from diary_entries t where user_id <> '11111111-1111-4111-8111-111111111111'),
  (select string_agg(t::text, '|' order by t::text) from episode_ratings t where user_id <> '11111111-1111-4111-8111-111111111111'),
  (select string_agg(t::text, '|' order by t::text) from top_picks t where user_id <> '11111111-1111-4111-8111-111111111111')))
$$;
-- A plan with only the lists given; the rest are empty.
create function pg_temp.plan(p jsonb) returns jsonb language sql as $$
 select '{"park":[],"update":[],"insert":[],"sessions":[],"diary_entries":[],"episode_ratings":[],"clear_top_picks":[],"top_picks":[],"notes":[],"remove":[]}'::jsonb
  || jsonb_build_object('user_id', coalesce(auth.uid(), '11111111-1111-4111-8111-111111111111')) || p
$$;
-- Must raise an error like p_like, and must leave every table exactly as it was.
create function pg_temp.refused(p_what text, p_plan jsonb, p_like text) returns void language plpgsql as $$
declare v_before text := pg_temp.snap();
begin
 begin
  perform public.restore_backup(p_plan);
 exception when others then
  if sqlerrm not like p_like then raise exception '%: wrong error: % (%)', p_what, sqlerrm, sqlstate; end if;
  if pg_temp.snap() is distinct from v_before then raise exception '%: refused, but something changed', p_what; end if;
  return;
 end;
 raise exception '%: accepted', p_what;
end $$;
-- One valid row of each kind of child, for the title given.
create function pg_temp.child(p_kind text, p_item text) returns jsonb language sql as $$
 select jsonb_build_object(p_kind, jsonb_build_array(jsonb_build_object('item_id', p_item) || case p_kind
  when 'sessions' then '{"id":"d1000000-0000-4000-8000-0000000000ff","watched_on":"2026-10-01","episodes":[{"ordinal":4,"season":1,"number":4,"title":null}],"is_rewatch":false,"progress_before":3,"progress_after":4,"status_before":"in_progress","started_at_before":null,"created_at":"2026-10-01T10:00:00Z"}'::jsonb
  when 'diary_entries' then '{"id":"d2000000-0000-4000-8000-0000000000ff","logged_on":"2026-10-02","minutes":null,"rating":4.5,"note":"x","is_rewatch":false,"finished":false,"created_at":"2026-10-02T10:00:00Z"}'
  when 'episode_ratings' then '{"kind":"episode","key":9,"rating":5,"note":null,"updated_at":"2026-10-03T10:00:00Z"}'
  when 'top_picks' then '{"id":"d3000000-0000-4000-8000-0000000000ff","month":"2026-10","position":1,"created_at":"2026-10-04T10:00:00Z"}'
  when 'notes' then '{"notes":"x"}' end))
$$;

-- Everything at once. Forged owners (user_id) are the friend throughout.
create temp table full_plan as select pg_temp.plan($j${
 "park":[
  {"id":"a0000000-0000-4000-8000-000000000001","patch":{"external_id":"restoring:a0000000-0000-4000-8000-000000000001","is_favorite":false}},
  {"id":"a0000000-0000-4000-8000-000000000002","patch":{"external_id":"restoring:a0000000-0000-4000-8000-000000000002","is_favorite":false}},
  {"id":"a0000000-0000-4000-8000-000000000003","patch":{"external_id":"restoring:a0000000-0000-4000-8000-000000000003","is_favorite":false}},
  {"id":"a0000000-0000-4000-8000-000000000004","patch":{"external_id":"restoring:a0000000-0000-4000-8000-000000000004","is_favorite":false}}],
 "update":[
  {"id":"a0000000-0000-4000-8000-000000000001","patch":{"external_id":"tv:2","is_favorite":false,"title":"One, renamed"}},
  {"id":"a0000000-0000-4000-8000-000000000002","patch":{"external_id":"tv:1","is_favorite":true}},
  {"id":"a0000000-0000-4000-8000-000000000003","patch":{"external_id":"3","is_favorite":false}},
  {"id":"a0000000-0000-4000-8000-000000000005","patch":{"is_favorite":true,"review":null,"genres":["Puzzle","Co-op"],"meta":{"k":[1]},"status":"on_hold","updated_at":"2026-02-02T00:00:00Z",
    "id":"a0000000-0000-4000-8000-0000000000ee","user_id":"22222222-2222-4222-8222-222222222222","created_at":"2000-01-01T00:00:00Z","notes":"forged"}}],
 "insert":[{"id":"a0000000-0000-4000-8000-000000000006","user_id":"22222222-2222-4222-8222-222222222222","media_type":"game","external_id":"4","title":"New","cover_url":null,"release_year":2020,"genres":["RPG"],"meta":{},"status":"completed","rating":3.5,"review":"Good","created_at":"2025-05-05T00:00:00Z","updated_at":"2025-05-06T00:00:00Z","completed_at":"2025-05-06T00:00:00Z","is_private":true,"started_at":"2025-05-01","is_favorite":false,"progress":null,"hours_played":12.5,"notes":"forged","pinned_at":null,"live_service":false,"current_thoughts":null}],
 "sessions":[{"id":"d1000000-0000-4000-8000-000000000001","item_id":"a0000000-0000-4000-8000-000000000001","user_id":"22222222-2222-4222-8222-222222222222","watched_on":"2026-10-01","episodes":[{"ordinal":4,"season":1,"number":4,"title":null}],"is_rewatch":false,"progress_before":3,"progress_after":4,"status_before":"in_progress","started_at_before":null,"created_at":"2026-10-01T10:00:00Z"}],
 "diary_entries":[{"id":"d2000000-0000-4000-8000-000000000001","item_id":"a0000000-0000-4000-8000-000000000006","user_id":"22222222-2222-4222-8222-222222222222","logged_on":"2026-10-02","minutes":90,"rating":null,"note":null,"is_rewatch":false,"finished":true,"created_at":"2026-10-02T10:00:00Z"}],
 "episode_ratings":[{"item_id":"a0000000-0000-4000-8000-000000000001","user_id":"22222222-2222-4222-8222-222222222222","kind":"episode","key":2,"rating":4.5,"note":"Twist","updated_at":"2026-10-03T10:00:00Z"}],
 "clear_top_picks":["e0000000-0000-4000-8000-000000000001","e0000000-0000-4000-8000-000000000002"],
 "top_picks":[{"id":"d3000000-0000-4000-8000-000000000001","item_id":"a0000000-0000-4000-8000-000000000006","user_id":"22222222-2222-4222-8222-222222222222","month":"2026-11","position":1,"created_at":"2026-10-04T10:00:00Z"}],
 "notes":[
  {"item_id":"a0000000-0000-4000-8000-000000000001","user_id":"22222222-2222-4222-8222-222222222222","notes":"Mine.\n\nFrom the file."},
  {"item_id":"a0000000-0000-4000-8000-000000000006","user_id":"22222222-2222-4222-8222-222222222222","notes":"New note."}],
 "remove":["a0000000-0000-4000-8000-000000000004"]}$j$) as plan;
grant select on full_plan to authenticated, anon;

-- 1. The very last step fails: nothing at all has changed.
create function pg_temp.block_delete() returns trigger language plpgsql as $$ begin raise exception 'Simulated failure'; end $$;
create trigger simulated_failure before delete on public.items for each row execute function pg_temp.block_delete();
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select pg_temp.refused('Failure at the last step', plan, 'Simulated failure') from full_plan;
reset role;
drop trigger simulated_failure on public.items;

-- 2. Refused, with every table unchanged.
set local role authenticated;
do $$
declare v_who text; v_kind text; v_plan jsonb := (select plan from full_plan);
begin
 foreach v_who in array array[
  'b0000000-0000-4000-8000-000000000001', -- a friend's title, which the owner can see
  'c0000000-0000-4000-8000-000000000001', -- a stranger's
  'a0000000-0000-4000-8000-0000000000aa'  -- one that is gone
 ] loop
  -- Added to the full plan, so real changes have to be undone too.
  perform pg_temp.refused('park '||v_who, jsonb_set(v_plan,'{park}',(v_plan->'park')||jsonb_build_object('id',v_who,'patch','{"external_id":"x","is_favorite":false}'::jsonb)), 'A title changed on another device%');
  perform pg_temp.refused('update '||v_who, jsonb_set(v_plan,'{update}',(v_plan->'update')||jsonb_build_object('id',v_who,'patch','{"title":"Taken"}'::jsonb)), 'A title changed on another device%');
  perform pg_temp.refused('remove '||v_who, jsonb_set(v_plan,'{remove}',(v_plan->'remove')||to_jsonb(v_who)), 'A title changed on another device%');
  foreach v_kind in array array['sessions','diary_entries','episode_ratings','top_picks','notes'] loop
   perform pg_temp.refused(v_kind||' '||v_who, pg_temp.plan(pg_temp.child(v_kind, v_who)), 'A title changed on another device%');
  end loop;
 end loop;
 -- Naming someone else's title as "new" doesn't get past the check: its id is taken.
 perform pg_temp.refused('insert over a friend''s title', pg_temp.plan(pg_temp.child('notes','b0000000-0000-4000-8000-000000000001')
   || jsonb_build_object('insert', jsonb_build_array((v_plan#>'{insert,0}')||'{"id":"b0000000-0000-4000-8000-000000000001"}'))), 'duplicate key%');
 -- Rows without an id, a title listed twice, and shapes that aren't a plan.
 perform pg_temp.refused('no id', pg_temp.plan('{"update":[{"patch":{"title":"x"}}]}'), 'A title changed%');
 perform pg_temp.refused('null id', pg_temp.plan('{"remove":[null]}'), 'A title changed%');
 perform pg_temp.refused('twice', pg_temp.plan('{"update":[{"id":"a0000000-0000-4000-8000-000000000001","patch":{"title":"x"}},{"id":"a0000000-0000-4000-8000-000000000001","patch":{"title":"y"}}]}'), '%changes a title twice%');
 perform pg_temp.refused('null plan', null, '%must be an object%');
 perform pg_temp.refused('array plan', '[]', '%must be an object%');
 perform pg_temp.refused('no account named', v_plan - 'user_id', '%different account%');
 perform pg_temp.refused('missing list', v_plan - 'remove', '%list called "remove"%');
 perform pg_temp.refused('list of the wrong type', v_plan||'{"notes":{}}', '%list called "notes"%');
 -- The table's own rules still hold.
 perform pg_temp.refused('bad rating', pg_temp.plan('{"update":[{"id":"a0000000-0000-4000-8000-000000000001","patch":{"rating":9}}]}'), '%items_rating_check%');
 perform pg_temp.refused('blank note', pg_temp.plan('{"notes":[{"item_id":"a0000000-0000-4000-8000-000000000001","notes":" "}]}'), '%item_notes_notes_check%');
 perform pg_temp.refused('episodes on a game', pg_temp.plan(pg_temp.child('sessions','a0000000-0000-4000-8000-000000000005')), '%row-level security%');
end $$;
-- A stranger and the friend can't use the owner's plan.
select set_config('request.jwt.claim.sub','44444444-4444-4444-8444-444444444444',true);
select pg_temp.refused('stranger', plan, '%different account%') from full_plan;
select pg_temp.refused('stranger, claiming the plan', plan || jsonb_build_object('user_id', auth.uid()), 'A title changed%') from full_plan;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
select pg_temp.refused('friend', plan, '%different account%') from full_plan;
select pg_temp.refused('friend, claiming the plan', plan || jsonb_build_object('user_id', auth.uid()), 'A title changed%') from full_plan;
-- Signed out: by role, and by a request with no person in it.
select set_config('request.jwt.claim.sub','',true);
select pg_temp.refused('nobody', plan, 'Sign in%') from full_plan;
set local role anon;
select pg_temp.refused('anon', plan, 'permission denied for function restore_backup') from full_plan;
reset role;
do $$ begin
 if has_function_privilege('anon','public.restore_backup(jsonb)','execute') then raise exception 'anon can execute'; end if;
 if exists (select 1 from pg_proc, aclexplode(proacl) a where oid='public.restore_backup(jsonb)'::regprocedure and a.grantee=0) then raise exception 'public can execute'; end if;
 if not has_function_privilege('authenticated','public.restore_backup(jsonb)','execute') then raise exception 'authenticated cannot execute'; end if;
 if (select prosecdef from pg_proc where oid='public.restore_backup(jsonb)'::regprocedure) then raise exception 'Must run as the caller'; end if;
end $$;

-- The favourite moves there and back, with the title gaining it listed first:
-- that breaks one_favorite_per_section unless parking lets go of it.
-- (The row lock needs two connections, so it was checked by hand, not here.)
savepoint favourite;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$ declare a text := 'a0000000-0000-4000-8000-000000000003'; b text := 'a0000000-0000-4000-8000-000000000005'; v_swap text; begin
 for i in 1..2 loop
  perform public.restore_backup(pg_temp.plan(jsonb_build_object(
   'park', jsonb_build_array(jsonb_build_object('id',a,'patch',jsonb_build_object('external_id','restoring:'||a,'is_favorite',false))),
   'update', jsonb_build_array(
    jsonb_build_object('id',b,'patch','{"is_favorite":true}'::jsonb),
    jsonb_build_object('id',a,'patch',jsonb_build_object('external_id',right(a,1),'is_favorite',false))))));
  if (select array_agg(id::text) from public.items where user_id=auth.uid() and media_type='game' and is_favorite) is distinct from array[b] then raise exception 'Favourite did not move'; end if;
  v_swap := a; a := b; b := v_swap;
 end loop;
end $$;
reset role;
rollback to savepoint favourite;

-- 3. The full plan applies.
create temp table others as select pg_temp.others() as h;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$ declare v jsonb; begin
 v := (select public.restore_backup(plan) from full_plan);
 if v <> '{"updated":4,"added":1,"sessions":1,"removed":1}' then raise exception 'Wrong counts: %', v; end if;
end $$;
reset role;
do $$
declare o uuid := '11111111-1111-4111-8111-111111111111'; r public.items%rowtype;
begin
 if (select array_agg(external_id||':'||title||':'||is_favorite order by id) from public.items where user_id=o) is distinct from
  array['tv:2:One, renamed:false','tv:1:Two:true','3:Was favourite:false','5:Patched:true','4:New:false'] then
  raise exception 'Swap, favourite, add or remove is wrong: %', (select array_agg(external_id||':'||title||':'||is_favorite order by id) from public.items where user_id=o); end if;
 -- Null sets null; an absent key leaves the column; id, owner, created_at and notes can't be patched.
 select * into r from public.items where id='a0000000-0000-4000-8000-000000000005';
 if r.review is not null then raise exception 'Null did not clear the review'; end if;
 if r.rating is distinct from 4.5 or r.progress is distinct from 7 or r.title <> 'Patched' then raise exception 'An absent key changed a column'; end if;
 if r.genres <> array['Puzzle','Co-op'] or r.meta <> '{"k":[1]}' or r.status <> 'on_hold' or r.updated_at <> '2026-02-02 00:00:00+00' then raise exception 'Patch values wrong'; end if;
 if r.user_id <> o or r.created_at <> '2026-01-05' or r.notes is not null then raise exception 'A protected column was patched'; end if;
 select * into r from public.items where id='a0000000-0000-4000-8000-000000000006';
 if (r.user_id,r.release_year,r.genres,r.status::text,r.rating,r.review,r.created_at,r.updated_at,r.completed_at,r.is_private,r.started_at,r.hours_played,r.notes) is distinct from
  (o,2020,array['RPG'],'completed',3.5,'Good','2025-05-05'::timestamptz,'2025-05-06'::timestamptz,'2025-05-06'::timestamptz,true,'2025-05-01'::date,12.5,null::text) then raise exception 'Added title wrong: %', r; end if;
 if not exists (select 1 from public.episode_watch_sessions where id='d1000000-0000-4000-8000-000000000001' and user_id=o and item_id='a0000000-0000-4000-8000-000000000001' and progress_after=4 and created_at='2026-10-01 10:00:00+00') then raise exception 'Session missing'; end if;
 if not exists (select 1 from public.diary_entries where id='d2000000-0000-4000-8000-000000000001' and user_id=o and minutes=90 and finished) then raise exception 'Diary entry missing'; end if;
 if (select array_agg(key||':'||rating order by key) from public.episode_ratings where user_id=o) is distinct from array['1:4.0','2:4.5'] then raise exception 'Episode ratings wrong'; end if;
 if (select array_agg(id::text) from public.top_picks where user_id=o) is distinct from array['d3000000-0000-4000-8000-000000000001'] then raise exception 'Top picks wrong'; end if;
 if (select array_agg(notes order by item_id) from public.item_notes where user_id=o) is distinct from array[E'Mine.\n\nFrom the file.','New note.'] then raise exception 'Notes wrong'; end if;
 if (select h from others) is distinct from pg_temp.others() then raise exception 'Another person''s rows changed'; end if;
end $$;

-- 4. Again: the same plan is refused whole, an empty one changes nothing, and
-- logs that already arrived under other ids aren't added twice.
set local role authenticated;
select pg_temp.refused('same plan again', plan, 'A title changed%') from full_plan;
do $$ declare v_before text := pg_temp.snap(); v jsonb; begin
 v := public.restore_backup(pg_temp.plan('{}'));
 v := public.restore_backup((select pg_temp.plan(jsonb_build_object(
  'sessions', jsonb_build_array((plan#>'{sessions,0}')||'{"id":"d1000000-0000-4000-8000-000000000002"}'),
  'diary_entries', jsonb_build_array((plan#>'{diary_entries,0}')||'{"id":"d2000000-0000-4000-8000-000000000002"}'))) from full_plan));
 if pg_temp.snap() is distinct from v_before then raise exception 'Repeating it changed something'; end if;
end $$;
reset role;
-- Running the migration again is harmless.
\ir ../supabase/migrations/20261224210000_restore_backup.sql
select 'restore backup ok';
rollback;
