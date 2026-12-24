-- Run against an isolated database with the goals migration.
-- Uses synthetic accounts only. All fixture changes are rolled back.
begin;
insert into auth.users(id) values ('11111111-1111-4111-8111-111111111111'), ('22222222-2222-4222-8222-222222222222');
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
insert into public.goals(user_id,year,scope,target) values
 ('11111111-1111-4111-8111-111111111111',2027,'all',50),
 ('11111111-1111-4111-8111-111111111111',2027,'game',12);
insert into public.goals(user_id,year,scope,target) values ('11111111-1111-4111-8111-111111111111',2027,'game',15)
 on conflict (user_id,year,scope) do update set target = excluded.target, updated_at = now();
do $$ begin
 if (select target from public.goals where scope='game') <> 15 then raise exception 'Upsert did not update'; end if;
 begin insert into public.goals(user_id,year,scope,target) values ('11111111-1111-4111-8111-111111111111',2027,'books',3); raise exception 'Unknown scope accepted';
 exception when check_violation then null; end;
 begin insert into public.goals(user_id,year,scope,target) values ('11111111-1111-4111-8111-111111111111',2027,'movie',0); raise exception 'Zero target accepted';
 exception when check_violation then null; end;
 begin insert into public.goals(user_id,year,scope,target) values ('22222222-2222-4222-8222-222222222222',2027,'movie',5); raise exception 'Wrote a goal for another user';
 exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $$ begin
 if (select count(*) from public.goals) <> 0 then raise exception 'Goals leaked to another user'; end if;
end $$;
update public.goals set target = 1;
delete from public.goals;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$ begin
 if (select count(*) from public.goals) <> 2 then raise exception 'Another user deleted goals'; end if;
 if (select target from public.goals where scope='all') <> 50 then raise exception 'Another user changed a goal'; end if;
end $$;
delete from public.goals where scope = 'game';
do $$ begin
 if (select count(*) from public.goals) <> 1 then raise exception 'Owner delete failed'; end if;
end $$;
select 'goals ok';
rollback;
