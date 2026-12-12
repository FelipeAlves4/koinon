-- Disposable Auth stack only. Every write is rolled back.
begin;
select set_config('me.manager_a',:'manager_a',false);
select set_config('me.manager_b',:'manager_b',false);
select set_config('me.member_a',:'member_a',false);
select set_config('me.member_b',:'member_b',false);
create function pg_temp.become(p_name text) returns void language sql as $$
 select set_config('request.jwt.claims',json_build_object(
  'sub',current_setting('me.'||p_name),'role','authenticated',
  'iss','http://127.0.0.1:54321/auth/v1','aud','authenticated')::text,true)
$$;
create function pg_temp.ensure(p_value boolean,p_message text) returns void language plpgsql as $$
begin if p_value is not true then raise exception 'RC1R: %',p_message; end if; end$$;
create function pg_temp.denied(p_sql text) returns void language plpgsql as $$
begin
 begin execute p_sql; exception when others then return; end;
 raise exception 'RC1R: unexpectedly allowed %',p_sql;
end$$;
grant execute on all functions in schema pg_temp to authenticated,anon;
create temp table me_values(key text primary key,value text);
grant all on me_values to authenticated;

set local role authenticated;
do $$
declare alpha constant uuid:='11111111-1111-4111-8111-111111111111';
 beta constant uuid:='22222222-2222-4222-8222-222222222222';
 slug_a text; req uuid; person_before uuid;
begin
 perform pg_temp.become('manager_a');
 slug_a:=public.create_member_invite(alpha,now()+interval '7 days');
 perform pg_temp.become('member_a');
 perform pg_temp.ensure(public.request_member_access(slug_a,'Pessoa Sintética Alfa')='pending','request');
 perform pg_temp.become('manager_a');
 select id into req from public.member_access_requests where organization_id=alpha and identity_id=current_setting('me.member_a')::uuid;
 perform pg_temp.ensure(public.review_member_access(req,'approved','in_person','41111111-1111-4111-8111-111111111111')='approved','approve');
 perform pg_temp.become('member_a');
 perform pg_temp.ensure((select count(*) from public.my_member_churches())=1,'login authorized');
 perform pg_temp.become('manager_a');
 select person_id into person_before from public.member_access where organization_id=alpha and identity_id=current_setting('me.member_a')::uuid;
 perform public.revoke_member_access(alpha,current_setting('me.member_a')::uuid);
 perform pg_temp.become('member_a');
 perform pg_temp.ensure((select count(*) from public.my_member_churches())=0,'open session loses access');
 perform pg_temp.ensure((select access_state from public.my_member_access_state() limit 1)='revoked','state revoked');
 perform pg_temp.ensure(public.request_member_access(slug_a,'Pessoa Sintética Alfa')='revoked','re-scan reports revoked, no self reactivation');
 perform pg_temp.denied(format('select public.reactivate_member_access(%L,%L)',alpha,current_setting('me.member_a')));
 perform pg_temp.become('member_b');
 perform pg_temp.denied(format('select public.reactivate_member_access(%L,%L)',alpha,current_setting('me.member_a')));
 perform pg_temp.become('manager_b');
 perform pg_temp.denied(format('select public.reactivate_member_access(%L,%L)',alpha,current_setting('me.member_a')));
 perform pg_temp.become('manager_a');
 perform pg_temp.denied(format('select public.reactivate_member_access(%L,%L)',alpha,current_setting('me.manager_a')));
 perform public.reactivate_member_access(alpha,current_setting('me.member_a')::uuid);
 perform pg_temp.become('member_a');
 perform pg_temp.ensure((select count(*) from public.my_member_churches())=1,'reactivated: same session regains access');
end$$;
reset role;
select pg_temp.ensure((select person_id from public.member_access where organization_id='11111111-1111-4111-8111-111111111111' and identity_id=current_setting('me.member_a')::uuid)='41111111-1111-4111-8111-111111111111' and (select count(*) from public.people where organization_id='11111111-1111-4111-8111-111111111111')>0,'same person preserved');
select pg_temp.ensure((select count(*) from public.member_access_audit where action in ('revoked','reactivated') and target_identity_id=current_setting('me.member_a')::uuid)=2,'audit trail');
rollback;
