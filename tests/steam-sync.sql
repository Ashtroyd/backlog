-- Run against an isolated database with the steam sync migration.
-- Uses synthetic accounts only. All fixture changes are rolled back.
begin;
insert into auth.users(id) values ('11111111-1111-4111-8111-111111111111'), ('22222222-2222-4222-8222-222222222222');
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
insert into public.steam_links(user_id, steam_id, persona_name) values ('11111111-1111-4111-8111-111111111111', '76561197960287930', 'Reviewer');
insert into public.steam_playtime(user_id, appid, name, minutes, last_played) values
 ('11111111-1111-4111-8111-111111111111', '620', 'Portal 2', 600, now()),
 ('11111111-1111-4111-8111-111111111111', '1145360', 'Hades', 90, now());
insert into public.steam_playtime(user_id, appid, name, minutes) values ('11111111-1111-4111-8111-111111111111', '620', 'Portal 2', 660)
 on conflict (user_id, appid) do update set minutes = excluded.minutes, updated_at = now();
update public.steam_links set last_synced_at = now(), last_status = 'ok';
do $$ begin
 if (select minutes from public.steam_playtime where appid = '620') <> 660 then raise exception 'Upsert did not update'; end if;
 begin insert into public.steam_links(user_id, steam_id) values ('11111111-1111-4111-8111-111111111111', '123'); raise exception 'Bad Steam id accepted';
 exception when check_violation or unique_violation then null; end;
 begin insert into public.steam_playtime(user_id, appid, name, minutes) values ('11111111-1111-4111-8111-111111111111', 'abc', 'x', 1); raise exception 'Bad appid accepted';
 exception when check_violation then null; end;
 begin insert into public.steam_playtime(user_id, appid, name, minutes) values ('11111111-1111-4111-8111-111111111111', '10', 'x', -1); raise exception 'Negative minutes accepted';
 exception when check_violation then null; end;
 begin update public.steam_links set last_status = 'weird'; raise exception 'Unknown status accepted';
 exception when check_violation then null; end;
 begin insert into public.steam_links(user_id, steam_id) values ('22222222-2222-4222-8222-222222222222', '76561197960287931'); raise exception 'Linked Steam for another user';
 exception when insufficient_privilege then null; end;
 begin insert into public.steam_playtime(user_id, appid, name, minutes) values ('22222222-2222-4222-8222-222222222222', '10', 'x', 1); raise exception 'Wrote playtime for another user';
 exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $$ begin
 if (select count(*) from public.steam_links) <> 0 then raise exception 'Steam link leaked'; end if;
 if (select count(*) from public.steam_playtime) <> 0 then raise exception 'Playtime leaked'; end if;
end $$;
update public.steam_playtime set dismissed = true;
delete from public.steam_links;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$ begin
 if (select count(*) from public.steam_links) <> 1 then raise exception 'Another user unlinked Steam'; end if;
 if exists (select 1 from public.steam_playtime where dismissed) then raise exception 'Another user changed playtime'; end if;
end $$;
update public.steam_playtime set dismissed = true where appid = '1145360';
delete from public.steam_playtime;
delete from public.steam_links;
do $$ begin
 if (select count(*) from public.steam_playtime) + (select count(*) from public.steam_links) <> 0 then raise exception 'Owner unlink failed'; end if;
end $$;
select 'steam sync ok';
rollback;
