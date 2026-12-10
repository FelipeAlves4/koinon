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
begin if p_value is not true then raise exception 'ME01: %',p_message; end if; end$$;
create function pg_temp.denied(p_sql text) returns void language plpgsql as $$
begin
 begin execute p_sql; exception when others then return; end;
 raise exception 'ME01: unexpectedly allowed %',p_sql;
end$$;
grant execute on all functions in schema pg_temp to authenticated,anon;
create temp table me_values(key text primary key,value text);
grant all on me_values to authenticated;

set local role authenticated;
do $$
declare alpha constant uuid:='11111111-1111-4111-8111-111111111111';
 beta constant uuid:='22222222-2222-4222-8222-222222222222';
 slug_a text;slug_b text;revoked_slug text;revoked_id uuid;
begin
 perform pg_temp.become('manager_a');
 slug_a:=public.create_member_invite(alpha,now()+interval '7 days');
 slug_b:=public.create_member_invite(beta,now()+interval '7 days');
 revoked_slug:=public.create_member_invite(alpha,now()+interval '1 day');
 select id into revoked_id from public.member_invites where slug=revoked_slug;
 perform public.revoke_member_invite(alpha,revoked_id);
 perform pg_temp.ensure((select count(*) from public.member_invite_preview(revoked_slug))=0,'revoked preview');
 insert into me_values values('slug_a',slug_a),('slug_b',slug_b);
 perform pg_temp.ensure((select count(*) from public.member_invites)=3,'manager invite read');
 perform pg_temp.become('member_a');
 perform pg_temp.ensure((select count(*) from public.people)=0,'member cannot read People');
 perform pg_temp.ensure((select count(*) from public.organization_memberships)=0,'member has no admin membership');
 perform pg_temp.ensure((select count(*) from public.member_invites)=0,'member cannot list invites');
 perform pg_temp.ensure(public.request_member_access(revoked_slug,'Pessoa Sintética Alfa')='unavailable','revoked invitation');
 perform pg_temp.ensure(public.request_member_access(slug_a,'Pessoa Sintética Alfa')='pending','first request');
 perform pg_temp.ensure(public.request_member_access(slug_a,'Pessoa Sintética Alfa')='pending','idempotent request');
 perform pg_temp.ensure((select count(*) from public.member_access_requests)=1,'own pending state');
 perform pg_temp.ensure(public.request_member_access(slug_b,'Pessoa Sintética Alfa')='pending','second church');
 perform pg_temp.ensure((select count(*) from public.member_access_requests)=2,'own two requests');
 perform pg_temp.denied(format('select public.create_member_invite(%L,now()+interval ''1 day'')',alpha));
 perform pg_temp.denied(format('select public.review_member_access(%L,''approved'',''in_person'',%L)',
   (select id from public.member_access_requests where organization_id=alpha and identity_id=current_setting('me.member_a')::uuid),
   '41111111-1111-4111-8111-111111111111'));
 perform pg_temp.become('member_b');
 perform pg_temp.ensure(public.request_member_access(slug_a,'Pessoa Sintética Beta')='pending','second account request');
 perform pg_temp.ensure((select count(*) from public.member_access_requests)=1,'other request hidden');
end$$;
reset role;
-- The request ID is selected as a privileged fixture, never disclosed through
-- the public invitation or member query.
insert into me_values values('request_alpha_a',
 (select id::text from public.member_access_requests where organization_id='11111111-1111-4111-8111-111111111111'
  and identity_id=current_setting('me.member_a')::uuid));

set local role authenticated;
do $$
declare alpha constant uuid:='11111111-1111-4111-8111-111111111111';
 beta constant uuid:='22222222-2222-4222-8222-222222222222';
 request_a uuid:=(select value::uuid from me_values where key='request_alpha_a');
 request_b uuid; request_beta uuid;
begin
 perform pg_temp.become('manager_b');
 perform pg_temp.denied(format('select public.review_member_access(%L,''rejected'')',request_a));
 perform pg_temp.become('manager_a');
 perform pg_temp.denied(format('select public.review_member_access(%L,''approved'',null,%L)',
  request_a,'41111111-1111-4111-8111-111111111111'));
 perform pg_temp.denied(format('select public.review_member_access(%L,''approved'',''in_person'',%L)',
  request_a,'42222222-2222-4222-8222-222222222222'));
 perform pg_temp.ensure(public.review_member_access(request_a,'approved','in_person',
  '41111111-1111-4111-8111-111111111111')='approved','existing People approval');
 perform pg_temp.ensure(public.review_member_access(request_a,'approved','in_person',
  '41111111-1111-4111-8111-111111111111')='approved','repeat approval');
 select id into request_b from public.member_access_requests where organization_id=alpha
  and identity_id=current_setting('me.member_b')::uuid;
 perform pg_temp.ensure(public.review_member_access(request_b,'rejected')='rejected','rejection');
 perform pg_temp.become('manager_b');
 select id into request_beta from public.member_access_requests where organization_id=beta
  and identity_id=current_setting('me.member_a')::uuid;
 perform pg_temp.ensure(public.review_member_access(request_beta,'approved','document_checked',null,
  '32222222-2222-4222-8222-222222222222')='approved','new People approval');
 perform pg_temp.ensure(not exists(select 1 from public.communication_preferences cp
  join public.member_access a on a.organization_id=cp.organization_id and a.person_id=cp.person_id
  where a.organization_id=beta and a.identity_id=current_setting('me.member_a')::uuid),
  'approval did not grant communication consent');
 perform pg_temp.become('manager_a');
 perform pg_temp.ensure(public.request_member_access((select value from me_values where key='slug_b'),
  'Gestor que é membro')='pending','pastoral account requests member role');
 perform pg_temp.denied(format('select public.review_member_access(%L,''approved'',''in_person'',null,%L)',
  (select id from public.member_access_requests where organization_id=beta and identity_id=current_setting('me.manager_a')::uuid),
  '32222222-2222-4222-8222-222222222222'));
 perform pg_temp.become('manager_b');
 perform pg_temp.ensure(public.review_member_access(
  (select id from public.member_access_requests where organization_id=beta and identity_id=current_setting('me.manager_a')::uuid),
  'approved','in_person',null,'32222222-2222-4222-8222-222222222222')='approved','distinct manager approves pastoral member');
 perform pg_temp.become('manager_a');
 perform pg_temp.ensure((select count(*) from public.my_member_churches())=1,'pastoral and member scopes coexist');
 perform pg_temp.ensure((select count(*) from public.organization_memberships)>0,'pastoral role preserved');
 perform pg_temp.become('member_a');
 perform pg_temp.ensure((select count(*) from public.my_member_churches())=2,'two active churches');
 perform pg_temp.ensure((select count(*) from public.people)=0,'approved member still cannot read People');
 perform pg_temp.ensure((select count(*) from public.journeys)=0,'approved member cannot read Care');
 perform pg_temp.denied(format('select public.revoke_member_access(%L,%L)',alpha,current_setting('me.member_b')));
 perform pg_temp.become('manager_a');
 perform public.revoke_member_access(alpha,current_setting('me.member_a')::uuid);
 perform pg_temp.become('member_a');
 perform pg_temp.ensure((select count(*) from public.my_member_churches())=1,'revocation effective in open session');
end$$;
reset role;

-- Expiration, revocation, suspension and unauthenticated execution.
insert into public.member_invites(organization_id,slug,expires_at,created_by)
 values('11111111-1111-4111-8111-111111111111','expiredME01token123456',now()-interval '1 hour',current_setting('me.manager_a')::uuid);
set local role anon;
select pg_temp.ensure((select count(*) from public.member_invite_preview('expiredME01token123456'))=0,'expired preview');
select pg_temp.denied('select public.request_member_access(''expiredME01token123456'',''Test Member'')');
reset role;
set local role authenticated;
select pg_temp.become('member_b');
select pg_temp.ensure(public.request_member_access('expiredME01token123456','Pessoa Sintética Beta')='unavailable','expired invitation');
reset role;
update public.organizations set status='suspended' where id='22222222-2222-4222-8222-222222222222';
set local role authenticated;
select pg_temp.become('member_a');
select pg_temp.ensure((select count(*) from public.my_member_churches())=0,'suspended church hidden');
select pg_temp.ensure(public.request_member_access((select value from me_values where key='slug_b'),'Pessoa Sintética Alfa')='unavailable','suspended invite');
rollback;
