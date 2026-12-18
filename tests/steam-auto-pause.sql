-- Run against an isolated database with the steam sync and auto-pause migrations.
begin;
insert into auth.users(id) values ('11111111-1111-4111-8111-111111111111');
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
insert into public.steam_links(user_id, steam_id) values ('11111111-1111-4111-8111-111111111111', '76561197960287930');
do $$ begin
 if (select pause_after_days from public.steam_links) <> 30 then raise exception 'Default is not a month'; end if;
end $$;
update public.steam_links set pause_after_days = 14;
update public.steam_links set pause_after_days = null;
do $$ begin
 begin update public.steam_links set pause_after_days = 7; raise exception 'Unsupported threshold accepted';
 exception when check_violation then null; end;
end $$;
select 'auto pause ok';
rollback;
