-- Run against an isolated database with the email_prefs migration.
-- Uses synthetic accounts only. All fixture changes are rolled back.
begin;
insert into auth.users(id) values ('11111111-1111-4111-8111-111111111111'), ('22222222-2222-4222-8222-222222222222');
insert into public.email_sends(user_id,kind,period) values ('22222222-2222-4222-8222-222222222222','year_recap','2026');
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
insert into public.email_prefs(user_id,year_recap) values ('11111111-1111-4111-8111-111111111111',false)
 on conflict (user_id) do update set year_recap = excluded.year_recap, updated_at = now();
do $$ begin
 if (select weekly_digest from public.email_prefs) then raise exception 'Digest should default off'; end if;
 begin insert into public.email_prefs(user_id) values ('22222222-2222-4222-8222-222222222222'); raise exception 'Wrote prefs for another user';
 exception when insufficient_privilege then null; end;
 begin insert into public.email_sends(user_id,kind,period) values ('11111111-1111-4111-8111-111111111111','test','x2026'); raise exception 'Client wrote the send log';
 exception when insufficient_privilege then null; end;
 if (select count(*) from public.email_sends) <> 0 then raise exception 'Send log leaked to another user'; end if;
end $$;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $$ begin
 if (select count(*) from public.email_prefs) <> 0 then raise exception 'Prefs leaked to another user'; end if;
 if (select count(*) from public.email_sends) <> 1 then raise exception 'Own send log not readable'; end if;
end $$;
update public.email_prefs set year_recap = true;
reset role;
do $$ begin
 if (select year_recap from public.email_prefs where user_id='11111111-1111-4111-8111-111111111111') then raise exception 'Another user changed prefs'; end if;
 begin insert into public.email_sends(user_id,kind,period) values ('22222222-2222-4222-8222-222222222222','year_recap','2026'); raise exception 'Duplicate send allowed';
 exception when unique_violation then null; end;
end $$;
rollback;
