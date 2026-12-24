-- Run with psql against an isolated database that has every migration:
--   psql -v ON_ERROR_STOP=1 -f tests/item-notes.sql
-- Uses synthetic accounts only. All fixture changes are rolled back.
\set ON_ERROR_STOP on
begin;
insert into auth.users(id) values
 ('11111111-1111-4111-8111-111111111111'), -- owner
 ('22222222-2222-4222-8222-222222222222'), -- accepted friend
 ('33333333-3333-4333-8333-333333333333'), -- pending friend
 ('44444444-4444-4444-8444-444444444444'); -- stranger
insert into public.friendships(requester_id, addressee_id, status) values
 ('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','accepted'),
 ('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111','pending');

-- 1. Moving existing notes: put rows in the old shape, then run the migration again.
alter table public.items disable trigger move_item_notes;
insert into public.items(id,user_id,media_type,external_id,title,notes,updated_at) values
 ('a0000000-0000-4000-8000-000000000001','11111111-1111-4111-8111-111111111111','game','1','Noted',E'  Two lines,\n"quotes" and é 日本 ','2026-01-02 03:04:05.678+00'),
 ('a0000000-0000-4000-8000-000000000002','11111111-1111-4111-8111-111111111111','game','2','No notes',null,'2026-01-03 00:00:00+00'),
 ('a0000000-0000-4000-8000-000000000003','11111111-1111-4111-8111-111111111111','game','3','Only spaces',E' \n ','2026-01-04 00:00:00+00'),
 ('b0000000-0000-4000-8000-000000000001','22222222-2222-4222-8222-222222222222','game','1','Friend title','Friend note','2026-01-05 00:00:00+00');
\ir ../supabase/migrations/20261224103537_private_item_notes.sql
do $$ begin
 if (select count(*) from public.item_notes) <> 2 then raise exception 'Wrong number of notes moved'; end if;
 if (select notes from public.item_notes where item_id='a0000000-0000-4000-8000-000000000001') is distinct from E'  Two lines,\n"quotes" and é 日本 ' then raise exception 'Text changed in the move'; end if;
 if exists (select 1 from public.items where notes is not null) then raise exception 'Column not emptied'; end if;
 if (select array_agg(updated_at order by id) from public.items) is distinct from
   array['2026-01-02 03:04:05.678+00','2026-01-03 00:00:00+00','2026-01-04 00:00:00+00','2026-01-05 00:00:00+00']::timestamptz[] then raise exception 'updated_at changed'; end if;
end $$;
-- A copy that doesn't match stops the migration and empties nothing.
savepoint mismatch;
alter table public.items disable trigger move_item_notes;
update public.items set notes='Different' where id='a0000000-0000-4000-8000-000000000001';
\set ON_ERROR_STOP off
\ir ../supabase/migrations/20261224103537_private_item_notes.sql
\set mismatch_state :SQLSTATE
\set ON_ERROR_STOP on
rollback to savepoint mismatch;
-- Third run, with nothing left to move, changes nothing.
\ir ../supabase/migrations/20261224103537_private_item_notes.sql
do $$ begin
 if (select count(*) from public.item_notes) <> 2 then raise exception 'Re-running changed notes'; end if;
 if not exists (select 1 from pg_trigger where tgrelid='public.items'::regclass and tgname='move_item_notes' and tgenabled='O') then raise exception 'Trigger missing'; end if;
end $$;

-- 2. The owner reads, adds, changes and deletes.
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
insert into public.item_notes(item_id,user_id,notes) values
 ('a0000000-0000-4000-8000-000000000002','11111111-1111-4111-8111-111111111111','First');
insert into public.item_notes(item_id,user_id,notes) values
 ('a0000000-0000-4000-8000-000000000002','11111111-1111-4111-8111-111111111111','Second')
 on conflict (item_id) do update set notes=excluded.notes, user_id=excluded.user_id;
do $$ begin
 if (select count(*) from public.item_notes) <> 2 then raise exception 'Owner should see exactly their two notes'; end if;
 if (select notes from public.item_notes where item_id='a0000000-0000-4000-8000-000000000002') <> 'Second' then raise exception 'Owner upsert failed'; end if;
 begin insert into public.item_notes(item_id,user_id,notes) values ('a0000000-0000-4000-8000-000000000003','11111111-1111-4111-8111-111111111111',E' \n'); raise exception 'Blank note accepted';
 exception when check_violation then null; end;
 begin insert into public.item_notes(item_id,user_id,notes) values ('b0000000-0000-4000-8000-000000000001','11111111-1111-4111-8111-111111111111','x'); raise exception 'Note attached to a friend''s title';
 exception when insufficient_privilege then null; end;
 begin insert into public.item_notes(item_id,user_id,notes) values ('a0000000-0000-4000-8000-000000000003','22222222-2222-4222-8222-222222222222','x'); raise exception 'Note written in another name';
 exception when insufficient_privilege then null; end;
 begin update public.item_notes set item_id='b0000000-0000-4000-8000-000000000001' where item_id='a0000000-0000-4000-8000-000000000002'; raise exception 'Note moved onto a friend''s title';
 exception when insufficient_privilege or unique_violation then null; end;
 begin update public.item_notes set user_id='22222222-2222-4222-8222-222222222222' where item_id='a0000000-0000-4000-8000-000000000002'; raise exception 'Note handed to another person';
 exception when insufficient_privilege then null; end;
end $$;
delete from public.item_notes where item_id='a0000000-0000-4000-8000-000000000002';
do $$ begin if (select count(*) from public.item_notes) <> 1 then raise exception 'Owner delete failed'; end if; end $$;

-- 3. Everyone else is refused: accepted friend, pending friend, stranger.
do $$
declare v_who uuid; v_rows integer;
begin
 foreach v_who in array array['22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333','44444444-4444-4444-8444-444444444444']::uuid[] loop
  perform set_config('request.jwt.claim.sub', v_who::text, true);
  if exists (select 1 from public.item_notes where user_id <> v_who) then raise exception '% can read the owner''s notes', v_who; end if;
  if exists (select 1 from public.items where notes is not null) then raise exception '% sees text in items.notes', v_who; end if;
  if v_who = '22222222-2222-4222-8222-222222222222' and not exists (select 1 from public.items where title='Noted') then raise exception 'A friend can no longer see the title itself'; end if;
  update public.item_notes set notes='changed' where item_id='a0000000-0000-4000-8000-000000000001';
  get diagnostics v_rows = row_count; if v_rows <> 0 then raise exception '% changed a note', v_who; end if;
  delete from public.item_notes where item_id='a0000000-0000-4000-8000-000000000001';
  get diagnostics v_rows = row_count; if v_rows <> 0 then raise exception '% deleted a note', v_who; end if;
  update public.items set notes='changed' where id='a0000000-0000-4000-8000-000000000001';
  get diagnostics v_rows = row_count; if v_rows <> 0 then raise exception '% wrote through items', v_who; end if;
  begin insert into public.item_notes(item_id,user_id,notes) values ('a0000000-0000-4000-8000-000000000002',v_who,'x'); raise exception '% attached a note to the owner''s title', v_who;
  exception when insufficient_privilege then null; end;
  begin insert into public.item_notes(item_id,user_id,notes) values ('a0000000-0000-4000-8000-000000000001',v_who,'x')
    on conflict (item_id) do update set notes=excluded.notes; raise exception '% upserted over a note', v_who;
  exception when insufficient_privilege then null; end;
  begin insert into public.items(user_id,media_type,external_id,title,notes) values ('11111111-1111-4111-8111-111111111111','game','x','x','x'); raise exception '% added a title for the owner', v_who;
  exception when insufficient_privilege then null; end;
 end loop;
end $$;
-- Signed out: not even an empty answer.
set local role anon;
select set_config('request.jwt.claim.sub','',true);
do $$ begin
 begin perform 1 from public.item_notes; raise exception 'Signed out can query notes'; exception when insufficient_privilege then null; end;
 begin insert into public.item_notes(item_id,user_id,notes) values ('a0000000-0000-4000-8000-000000000002','11111111-1111-4111-8111-111111111111','x'); raise exception 'Signed out can write notes'; exception when insufficient_privilege then null; end;
 begin update public.item_notes set notes='x'; raise exception 'Signed out can change notes'; exception when insufficient_privilege then null; end;
 begin delete from public.item_notes; raise exception 'Signed out can delete notes'; exception when insufficient_privilege then null; end;
end $$;

-- 4. An older copy of the app still sends items.notes.
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
insert into public.items(id,user_id,media_type,external_id,title,notes) values
 ('a0000000-0000-4000-8000-000000000004','11111111-1111-4111-8111-111111111111','movie','4','Old insert','From insert'),
 ('a0000000-0000-4000-8000-000000000005','11111111-1111-4111-8111-111111111111','movie','5','Old insert, no note',null),
 ('a0000000-0000-4000-8000-000000000006','11111111-1111-4111-8111-111111111111','movie','6','Old insert, blank','  ');
update public.items set notes='From update', rating=4 where id='a0000000-0000-4000-8000-000000000005';
do $$ begin
 if exists (select 1 from public.items where notes is not null) then raise exception 'items.notes kept text'; end if;
 if (select notes from public.item_notes where item_id='a0000000-0000-4000-8000-000000000004') is distinct from 'From insert' then raise exception 'Insert lost a note'; end if;
 if (select notes from public.item_notes where item_id='a0000000-0000-4000-8000-000000000005') is distinct from 'From update' then raise exception 'Update lost a note'; end if;
 if (select rating from public.items where id='a0000000-0000-4000-8000-000000000005') <> 4 then raise exception 'Other fields lost'; end if;
 if exists (select 1 from public.item_notes where item_id='a0000000-0000-4000-8000-000000000006') then raise exception 'Blank note stored'; end if;
end $$;
-- Null never deletes; a retry doesn't repeat; new text joins the saved note.
update public.items set notes=null, rating=5 where id='a0000000-0000-4000-8000-000000000005';
do $$ begin if (select notes from public.item_notes where item_id='a0000000-0000-4000-8000-000000000005') is distinct from 'From update' then raise exception 'Null erased a note'; end if; end $$;
update public.items set notes='Typed later' where id='a0000000-0000-4000-8000-000000000005';
update public.items set notes='Typed later' where id='a0000000-0000-4000-8000-000000000005';
do $$ begin if (select notes from public.item_notes where item_id='a0000000-0000-4000-8000-000000000005') is distinct from E'From update\n\nTyped later' then raise exception 'Saved note was replaced or repeated'; end if; end $$;
update public.items set notes=E'From update\n\nTyped later, longer' where id='a0000000-0000-4000-8000-000000000005';
do $$ begin if (select notes from public.item_notes where item_id='a0000000-0000-4000-8000-000000000005') is distinct from E'From update\n\nTyped later, longer' then raise exception 'Extended note not saved'; end if; end $$;
-- Upserts: skipped rows leave nothing behind, new rows and merges keep their note.
insert into public.items(user_id,media_type,external_id,title,notes) values
 ('11111111-1111-4111-8111-111111111111','movie','4','Skipped','Skipped note'),
 ('11111111-1111-4111-8111-111111111111','movie','7','Added','Added note')
 on conflict (user_id,media_type,external_id) do nothing;
insert into public.items(user_id,media_type,external_id,title,notes) values
 ('11111111-1111-4111-8111-111111111111','movie','6','Merged','Merged note')
 on conflict (user_id,media_type,external_id) do update set title=excluded.title, notes=excluded.notes;
do $$ begin
 if exists (select 1 from public.item_notes where notes='Skipped note') then raise exception 'Skipped row left a note'; end if;
 if (select n.notes from public.item_notes n join public.items i on i.id=n.item_id where i.external_id='7') is distinct from 'Added note' then raise exception 'Upsert insert lost a note'; end if;
 if (select notes from public.item_notes where item_id='a0000000-0000-4000-8000-000000000006') is distinct from 'Merged note' then raise exception 'Upsert merge lost a note'; end if;
 if exists (select 1 from public.items where notes is not null) then raise exception 'Upsert kept text in items.notes'; end if;
end $$;
-- The logging function returns the title without its note, and keeps the note.
do $$ begin
 if (public.log_diary_entry('d0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000004',current_date))->>'notes' is not null then raise exception 'Logging returned notes'; end if;
 if not exists (select 1 from public.item_notes where item_id='a0000000-0000-4000-8000-000000000004') then raise exception 'Logging erased a note'; end if;
end $$;
-- The server's own role, with nobody signed in.
set local role service_role;
select set_config('request.jwt.claim.sub','',true);
insert into public.items(id,user_id,media_type,external_id,title,notes) values
 ('b0000000-0000-4000-8000-000000000002','22222222-2222-4222-8222-222222222222','movie','8','Server insert','Server note');
update public.items set hours_played=3 where id='a0000000-0000-4000-8000-000000000001';
do $$ begin
 if (select user_id from public.item_notes where item_id='b0000000-0000-4000-8000-000000000002') is distinct from '22222222-2222-4222-8222-222222222222' then raise exception 'Server insert note has the wrong owner'; end if;
 if exists (select 1 from public.items where notes is not null) then raise exception 'Server insert kept text'; end if;
end $$;

-- 5. Deleting the title, or the person, deletes the note.
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
delete from public.items where id='a0000000-0000-4000-8000-000000000004';
reset role;
do $$ begin if exists (select 1 from public.item_notes where item_id='a0000000-0000-4000-8000-000000000004') then raise exception 'Note outlived its title'; end if; end $$;
delete from auth.users where id='11111111-1111-4111-8111-111111111111';
do $$ begin
 if exists (select 1 from public.item_notes where user_id='11111111-1111-4111-8111-111111111111') then raise exception 'Notes outlived their owner'; end if;
 if (select count(*) from public.item_notes) <> 2 then raise exception 'Another person''s notes went too'; end if;
end $$;
-- P0001 is the migration's own "Notes not moved" exception.
select case when :'mismatch_state' = 'P0001' then 'item notes ok' else (1/0)::text end;
rollback;
