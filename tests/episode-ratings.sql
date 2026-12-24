-- Run against an isolated database with the items + episode_ratings migrations.
-- Uses synthetic accounts only. All fixture changes are rolled back.
begin;
insert into auth.users(id) values ('11111111-1111-4111-8111-111111111111'), ('22222222-2222-4222-8222-222222222222');
insert into public.items(id,user_id,media_type,external_id,title) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','series','1','Test series'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','22222222-2222-4222-8222-222222222222','series','1','Other user'),
 ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','11111111-1111-4111-8111-111111111111','game','1','Test game');
-- Even a friend who can see the library row must not see episode ratings.
create policy "test friend reads items" on public.items for select to authenticated using (true);
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);

insert into public.episode_ratings(item_id,user_id,kind,key,rating) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','episode',4,4.5),
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','season',1,4);
-- Upsert (what the client sends) changes a rating in place and adds a note.
insert into public.episode_ratings(item_id,user_id,kind,key,rating,note) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','episode',4,3,'Slow middle')
 on conflict (item_id,kind,key) do update set rating = excluded.rating, note = excluded.note, updated_at = now();
do $$ begin
 if (select rating from public.episode_ratings where kind='episode' and key=4) <> 3 then raise exception 'Upsert did not update'; end if;
 if (select note from public.episode_ratings where kind='episode' and key=4) <> 'Slow middle' then raise exception 'Note missing'; end if;
 if (select count(*) from public.episode_ratings) <> 2 then raise exception 'Expected two rows'; end if;
end $$;

do $$ begin
 begin insert into public.episode_ratings(item_id,user_id,kind,key) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','episode',5); raise exception 'Empty row accepted';
 exception when check_violation then null; end;
 begin insert into public.episode_ratings(item_id,user_id,kind,key,rating) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','arc',1,3); raise exception 'Unknown kind accepted';
 exception when check_violation then null; end;
 begin insert into public.episode_ratings(item_id,user_id,kind,key,rating) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','episode',6,3.3); raise exception 'Odd rating accepted';
 exception when check_violation then null; end;
 begin insert into public.episode_ratings(item_id,user_id,kind,key,rating) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','11111111-1111-4111-8111-111111111111','episode',1,3); raise exception 'Rated a game episode';
 exception when insufficient_privilege then null; end;
 begin insert into public.episode_ratings(item_id,user_id,kind,key,rating) values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','11111111-1111-4111-8111-111111111111','episode',1,3); raise exception 'Rated another user''s title';
 exception when insufficient_privilege then null; end;
 begin insert into public.episode_ratings(item_id,user_id,kind,key,rating) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','22222222-2222-4222-8222-222222222222','episode',7,3); raise exception 'Wrote as another user';
 exception when insufficient_privilege then null; end;
end $$;

-- Another account can't see, change or delete them.
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $$ begin
 if (select count(*) from public.episode_ratings) <> 0 then raise exception 'Ratings leaked to another user'; end if;
end $$;
update public.episode_ratings set rating = 1;
delete from public.episode_ratings;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$ begin
 if (select count(*) from public.episode_ratings) <> 2 then raise exception 'Another user deleted ratings'; end if;
 if (select rating from public.episode_ratings where kind='season' and key=1) <> 4 then raise exception 'Another user changed a rating'; end if;
end $$;
-- Removing the title removes its ratings.
reset role;
delete from public.items where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
do $$ begin
 if (select count(*) from public.episode_ratings) <> 0 then raise exception 'Ratings outlived their title'; end if;
end $$;
select 'episode ratings ok';
rollback;
