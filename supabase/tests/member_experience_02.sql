-- Disposable Auth stack only. All fixture writes are rolled back.
begin;
select set_config('me02.member_a',:'member_a',false);
select set_config('me02.member_b',:'member_b',false);
select set_config('me02.manager_a',:'manager_a',false);
create function pg_temp.become(p_name text) returns void language sql as $$
 select set_config('request.jwt.claims',json_build_object('sub',current_setting('me02.'||p_name),
  'role','authenticated','iss','http://127.0.0.1:54321/auth/v1','aud','authenticated')::text,true)
$$;
create function pg_temp.ensure(p_ok boolean,p_message text) returns void language plpgsql as $$
begin if p_ok is not true then raise exception 'ME02: %',p_message; end if; end$$;
create function pg_temp.denied(p_sql text) returns void language plpgsql as $$
begin begin execute p_sql; exception when others then return; end;
 raise exception 'ME02: unexpectedly allowed %',p_sql; end$$;
grant execute on all functions in schema pg_temp to authenticated,anon;

with invite as (
 insert into public.member_invites(organization_id,slug,expires_at,created_by)
 values('11111111-1111-4111-8111-111111111111','me02fixturealphasecure',now()+interval '1 day',
  current_setting('me02.manager_a')::uuid) returning id
), request as (
 insert into public.member_access_requests(organization_id,identity_id,invite_id,requested_name,
  status,person_id,reviewed_by,reviewed_at,verification_method)
 select '11111111-1111-4111-8111-111111111111',current_setting('me02.member_a')::uuid,id,
  'Visitante Alfa Um','approved','41111111-1111-4111-8111-111111111111',
  current_setting('me02.manager_a')::uuid,now(),'in_person' from invite returning id
)
insert into public.member_access(organization_id,identity_id,person_id,approved_request_id,approved_by)
select '11111111-1111-4111-8111-111111111111',current_setting('me02.member_a')::uuid,
 '41111111-1111-4111-8111-111111111111',id,current_setting('me02.manager_a')::uuid from request;

set local role authenticated;
select pg_temp.become('member_a');
select pg_temp.ensure(public.save_member_tour_progress('member-welcome',1,'active',0)='active','start');
select pg_temp.ensure(public.save_member_tour_progress('member-welcome',1,'active',2)='active','advance');
select pg_temp.ensure(public.save_member_tour_progress('member-welcome',1,'completed',3)='completed','complete');
select pg_temp.ensure((select status='completed' and step=3 from public.member_tour_progress
 where tour_id='member-welcome' and version=1),'own completion');
select pg_temp.ensure(public.save_member_tour_progress('member-welcome',1,'active',0)='active','restart');
select pg_temp.ensure(public.save_member_tour_progress('member-welcome',1,'skipped',0)='skipped','skip');
select pg_temp.ensure(public.save_member_tour_progress('member-welcome',2,'completed',3)='completed','new version');
select pg_temp.ensure((select count(*) from public.member_tour_progress)=2,'versioned own rows');
select pg_temp.denied('select public.save_manager_tour_progress(''11111111-1111-4111-8111-111111111111'',1,''active'',0)');
select pg_temp.denied('select public.save_member_tour_progress(''../bad'',1,''active'',0)');
select pg_temp.denied('select public.save_member_tour_progress(''member-welcome'',1,''active'',31)');
select pg_temp.denied('insert into public.member_tour_progress(identity_id,tour_id,version,status,step)
 values(current_setting(''me02.member_a'')::uuid,''direct'',1,''active'',0)');
select pg_temp.become('member_b');
select pg_temp.ensure((select count(*) from public.member_tour_progress)=0,'other identity hidden');
select pg_temp.denied('select public.save_member_tour_progress(''member-welcome'',1,''active'',0)');
select pg_temp.become('manager_a');
select pg_temp.ensure(public.save_manager_tour_progress('11111111-1111-4111-8111-111111111111',1,'active',0)='active','manager start');
select pg_temp.ensure(public.save_manager_tour_progress('11111111-1111-4111-8111-111111111111',1,'completed',4)='completed','manager completion');
select pg_temp.ensure((select status='completed' and step=4 from public.member_tour_progress
 where tour_id='manager-11111111-1111-4111-8111-111111111111' and version=1),'manager own progress');
select pg_temp.denied('select public.save_manager_tour_progress(''33333333-3333-4333-8333-333333333333'',1,''active'',0)');
select pg_temp.become('member_a');
select pg_temp.ensure((select count(*) from public.member_tour_progress where tour_id like 'manager-%')=0,'manager progress isolated');
reset role;
update public.member_access set revoked_at=now(),revoked_by=current_setting('me02.manager_a')::uuid
 where identity_id=current_setting('me02.member_a')::uuid;
set local role authenticated;
select pg_temp.become('member_a');
select pg_temp.denied('select public.save_member_tour_progress(''member-welcome'',1,''active'',0)');
reset role;
set local role anon;
select pg_temp.denied('select public.save_member_tour_progress(''member-welcome'',1,''active'',0)');
select pg_temp.denied('select public.save_manager_tour_progress(''11111111-1111-4111-8111-111111111111'',1,''active'',0)');
select pg_temp.denied('select count(*) from public.member_tour_progress');
rollback;
