-- Run only in the disposable Auth stack with synthetic seed IDs. All writes roll back.
begin;
select set_config('finance.manager_a',:'manager_a',false);
select set_config('finance.manager_b',:'manager_b',false);
select set_config('finance.collaborator',:'collaborator',false);
select set_config('finance.member_a',:'member_a',false);
select set_config('finance.platform_admin',:'platform_admin',false);
create function pg_temp.finance_become(p_name text) returns void language sql as $$
 select set_config('request.jwt.claims',json_build_object('sub',current_setting('finance.'||p_name),
  'role','authenticated','iss','http://127.0.0.1:54321/auth/v1','aud','authenticated')::text,true)
$$;
create function pg_temp.finance_ensure(p_ok boolean,p_message text) returns void language plpgsql as $$
begin if p_ok is not true then raise exception 'FIN-A: %',p_message; end if; end$$;
create function pg_temp.finance_denied(p_sql text) returns void language plpgsql as $$
begin begin execute p_sql; exception when others then return; end;
 raise exception 'FIN-A: unexpectedly allowed %',p_sql; end$$;
grant execute on all functions in schema pg_temp to authenticated,anon;

set local role authenticated;
select pg_temp.finance_become('member_a');
select pg_temp.finance_denied('select public.finance_activate(''11111111-1111-4111-8111-111111111111''::uuid)');
select pg_temp.finance_ensure((select count(*)=0 from public.finance_access),'member sees no access records');
select pg_temp.finance_ensure((select count(*)=0 from public.finance_entries),'member sees no entries');
select pg_temp.finance_ensure((select count(*)=0 from public.finance_settings),'member sees no internal Pix settings');

select pg_temp.finance_become('collaborator');
select pg_temp.finance_denied('select public.finance_activate(''11111111-1111-4111-8111-111111111111''::uuid)');
select pg_temp.finance_ensure((select count(*)=0 from public.finance_categories),'collaborator has no default finance access');

select pg_temp.finance_become('manager_a');
select public.finance_activate('11111111-1111-4111-8111-111111111111'::uuid);
select pg_temp.finance_ensure(koinon_private.finance_role('11111111-1111-4111-8111-111111111111'::uuid)='administrador_financeiro','first manager is administrator');
select pg_temp.finance_ensure((select count(*)=8 from public.finance_categories),'default categories created');
select pg_temp.finance_ensure((select count(*)=1 from public.finance_access_audit where action='activated'),'activation audited');
reset role;
insert into public.finance_entries(organization_id,kind,category_id,amount_cents,occurred_on,created_by)
 select organization_id,kind,id,12550,current_date,current_setting('finance.manager_a')::uuid
 from public.finance_categories where organization_id='11111111-1111-4111-8111-111111111111' and name='Dízimos';
set local role authenticated;
select pg_temp.finance_become('manager_a');
select pg_temp.finance_denied('select public.finance_activate(''11111111-1111-4111-8111-111111111111''::uuid)');
select pg_temp.finance_denied('select contributor_person_id from public.finance_entries');
select pg_temp.finance_ensure(koinon_private.finance_role('22222222-2222-4222-8222-222222222222'::uuid) is null,'membership in beta does not grant financial access');
select pg_temp.finance_denied('insert into public.finance_entries(organization_id,kind,category_id,amount_cents,occurred_on,created_by) values (''11111111-1111-4111-8111-111111111111'',''receita'',gen_random_uuid(),100,current_date,current_setting(''finance.manager_a'')::uuid)');
select public.finance_set_access('11111111-1111-4111-8111-111111111111'::uuid,current_setting('finance.collaborator')::uuid,'tesoureiro',true);
select pg_temp.finance_denied(format('select public.finance_set_access(%L,%L,%L,false)',
  '11111111-1111-4111-8111-111111111111',current_setting('finance.manager_a'),'administrador_financeiro'));
select pg_temp.finance_ensure((select count(*)=1 from public.finance_access_audit where action='granted'),'grant audited');

select pg_temp.finance_become('collaborator');
select pg_temp.finance_ensure(koinon_private.finance_role('11111111-1111-4111-8111-111111111111'::uuid)='tesoureiro','treasurer role visible');
select pg_temp.finance_ensure((select count(*)=8 from public.finance_categories),'treasurer sees only alpha categories');
select pg_temp.finance_ensure((select count(*)=0 from public.finance_settings),'treasurer cannot read private Pix settings');
select pg_temp.finance_denied(format('select public.finance_set_access(%L,%L,%L,true)',
  '11111111-1111-4111-8111-111111111111',current_setting('finance.collaborator'),'administrador_financeiro'));

select pg_temp.finance_become('manager_b');
select pg_temp.finance_ensure((select count(*)=0 from public.finance_categories),'beta manager cannot read alpha finance');
select pg_temp.finance_denied('select public.finance_set_access(''11111111-1111-4111-8111-111111111111''::uuid,gen_random_uuid(),''tesoureiro'',true)');
select public.finance_activate('22222222-2222-4222-8222-222222222222'::uuid);
select pg_temp.finance_ensure((select count(*)=8 from public.finance_categories),'beta has separate categories');

reset role;
-- Set up one approved synthetic member for the member-only projection.
insert into public.member_invites(organization_id,slug,expires_at,created_by)
 values('11111111-1111-4111-8111-111111111111','financefixture00000001',now()+interval '1 day',current_setting('finance.manager_a')::uuid);
insert into public.member_access_requests(organization_id,identity_id,invite_id,requested_name,status,person_id,reviewed_by,reviewed_at,verification_method)
 select '11111111-1111-4111-8111-111111111111',current_setting('finance.member_a')::uuid,id,'Membro financeiro sintético','approved',
 '41111111-1111-4111-8111-111111111111',current_setting('finance.manager_a')::uuid,now(),'in_person'
 from public.member_invites where slug='financefixture00000001';
insert into public.member_access(organization_id,identity_id,person_id,approved_request_id,approved_by)
 select organization_id,identity_id,person_id,id,current_setting('finance.manager_a')::uuid
 from public.member_access_requests where requested_name='Membro financeiro sintético';
update public.finance_settings set pix_key='igreja@example.invalid',pix_type='email',instructions='Instrução sintética',published=true
 where organization_id='11111111-1111-4111-8111-111111111111';
set local role authenticated;
select pg_temp.finance_become('member_a');
select pg_temp.finance_ensure((select count(*)=1 from public.member_contribution_info('11111111-1111-4111-8111-111111111111'::uuid)),'member sees published Pix projection');
select pg_temp.finance_ensure((select count(*)=0 from public.member_contribution_info('22222222-2222-4222-8222-222222222222'::uuid)),'member cannot see other church Pix');
select pg_temp.finance_ensure((select count(*)=0 from public.finance_settings),'Pix projection does not grant table read');
select pg_temp.finance_ensure((select count(*)=0 from public.finance_entries),'member cannot read financial entry');
select pg_temp.finance_denied('update public.finance_settings set published=false where organization_id=''11111111-1111-4111-8111-111111111111''');
reset role;
update public.finance_settings set published=false where organization_id='11111111-1111-4111-8111-111111111111';
set local role authenticated;
select pg_temp.finance_become('member_a');
select pg_temp.finance_ensure((select count(*)=0 from public.member_contribution_info('11111111-1111-4111-8111-111111111111'::uuid)),'unpublished Pix hidden');
reset role;
-- The only eligible alpha administrator loses the church membership. A manager
-- requests recovery, but cannot approve their own request. Two separate support
-- administrators can approve without receiving access to financial records.
update public.organization_memberships set active=false
 where organization_id='11111111-1111-4111-8111-111111111111' and user_id=current_setting('finance.manager_a')::uuid;
insert into public.organization_memberships(organization_id,user_id,role,active)
 values('11111111-1111-4111-8111-111111111111',current_setting('finance.manager_b')::uuid,'gestor',true);
insert into public.platform_administrators(user_id,active)
 values(current_setting('finance.manager_a')::uuid,true);
set local role authenticated;
select pg_temp.finance_become('manager_b');
select pg_temp.finance_ensure(koinon_private.finance_role('11111111-1111-4111-8111-111111111111'::uuid) is null,'new manager has no implicit finance access');
select set_config('finance.request_id',public.finance_request_recovery('11111111-1111-4111-8111-111111111111'::uuid,
 'Perda sintética de acesso financeiro')::text,false);
select pg_temp.finance_denied(format('select public.finance_approve_recovery_as_manager(%L::uuid)',current_setting('finance.request_id')));
select pg_temp.finance_become('platform_admin');
select public.finance_approve_recovery_as_support(current_setting('finance.request_id')::uuid);
select pg_temp.finance_ensure((select count(*)=0 from public.finance_entries),'support cannot read entries');
select pg_temp.finance_denied(format('select public.finance_approve_recovery_as_support(%L::uuid)',current_setting('finance.request_id')));
select pg_temp.finance_become('manager_a');
select public.finance_approve_recovery_as_support(current_setting('finance.request_id')::uuid);
select pg_temp.finance_ensure((select count(*)=0 from public.finance_entries),'second support cannot read entries');
select pg_temp.finance_become('manager_b');
select pg_temp.finance_ensure(koinon_private.finance_role('11111111-1111-4111-8111-111111111111'::uuid)='administrador_financeiro','recovery grants only target');
select pg_temp.finance_ensure((select count(*)=1 from public.finance_access_audit where action='recovered'),'recovery audited');
rollback;
select 'finance_core: all checks passed';
