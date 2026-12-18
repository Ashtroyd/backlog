-- Run against an isolated database with the items + diary_entries migrations.
-- Uses synthetic accounts only. All fixture changes are rolled back.
begin;
insert into auth.users(id) values ('11111111-1111-4111-8111-111111111111'), ('22222222-2222-4222-8222-222222222222');
insert into public.items(id,user_id,media_type,external_id,title,status,hours_played) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','game','1','Test game','backlog',2),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','22222222-2222-4222-8222-222222222222','movie','1','Other user film','backlog',null),
 ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','11111111-1111-4111-8111-111111111111','movie','2','Test film','completed',null);
update public.items set completed_at = '2024-05-01T12:00:00Z', rating = 3 where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
-- Even a friend who can see the library row must not see diary dates.
create policy "test friend reads items" on public.items for select to authenticated using (true);
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);

-- A 90-minute session starts a waiting game and adds its time.
select public.log_diary_entry('d1111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','2026-12-10',90,null,'  First boss  ');
do $$ begin
 if (select status from public.items where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') <> 'in_progress' then raise exception 'Session did not start the game'; end if;
 if (select hours_played from public.items where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') <> 3.5 then raise exception 'Hours not added'; end if;
 if (select started_at from public.items where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') <> '2026-12-10' then raise exception 'Start date not set'; end if;
 if (select note from public.diary_entries where id='d1111111-1111-4111-8111-111111111111') <> 'First boss' then raise exception 'Note not trimmed'; end if;
end $$;
-- Retrying the same request changes nothing.
select public.log_diary_entry('d1111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','2026-12-10',90);
do $$ begin
 if (select hours_played from public.items where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') <> 3.5 then raise exception 'Retry double-counted hours'; end if;
 if (select count(*) from public.diary_entries) <> 1 then raise exception 'Retry duplicated the entry'; end if;
end $$;
-- Finishing completes on the logged day and sets the rating.
select public.log_diary_entry('d2222222-2222-4222-8222-222222222222','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','2026-12-12',30,4.5,null,false,true);
do $$ begin
 if (select status from public.items where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') <> 'completed' then raise exception 'Not completed'; end if;
 if (select completed_at from public.items where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') <> '2026-12-12T12:00:00Z' then raise exception 'Wrong completion date'; end if;
 if (select rating from public.items where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') <> 4.5 then raise exception 'Rating not set'; end if;
end $$;
-- A rewatch keeps the original finish date and start date, but takes the new rating.
select public.log_diary_entry('d3333333-3333-4333-8333-333333333333','cccccccc-cccc-4ccc-8ccc-cccccccccccc','2026-12-14',null,4,null,true,true);
do $$ begin
 if (select completed_at from public.items where id='cccccccc-cccc-4ccc-8ccc-cccccccccccc') <> '2024-05-01T12:00:00Z' then raise exception 'Rewatch moved finish date'; end if;
 if (select started_at from public.items where id='cccccccc-cccc-4ccc-8ccc-cccccccccccc') is not null then raise exception 'Rewatch set a start date'; end if;
 if (select rating from public.items where id='cccccccc-cccc-4ccc-8ccc-cccccccccccc') <> 4 then raise exception 'Rewatch rating not kept'; end if;
end $$;
-- Bad input is refused.
do $$ begin
 begin perform public.log_diary_entry(gen_random_uuid(),'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',current_date + 5); raise exception 'Future date accepted';
 exception when raise_exception then if sqlerrm = 'Future date accepted' then raise; end if; end;
 begin perform public.log_diary_entry(gen_random_uuid(),'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',current_date,null,4.3); raise exception 'Odd rating accepted';
 exception when check_violation then null; end;
 begin perform public.log_diary_entry(gen_random_uuid(),'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',current_date); raise exception 'Logged on another user''s title';
 exception when raise_exception then if sqlerrm <> 'Title unavailable.' then raise; end if; end;
end $$;
-- Another account sees none of it, and can't delete it.
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $$ begin
 if (select count(*) from public.diary_entries) <> 0 then raise exception 'Diary leaked to another user'; end if;
end $$;
delete from public.diary_entries;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$ begin
 if (select count(*) from public.diary_entries) <> 3 then raise exception 'Another user deleted entries'; end if;
end $$;
-- The owner can delete their own entry.
delete from public.diary_entries where id = 'd3333333-3333-4333-8333-333333333333';
do $$ begin
 if (select count(*) from public.diary_entries) <> 2 then raise exception 'Owner delete failed'; end if;
end $$;
select 'diary entries ok';
rollback;
