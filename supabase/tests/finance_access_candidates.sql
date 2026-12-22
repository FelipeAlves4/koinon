begin;
select set_config('fc.manager_a',:'manager_a',false);
select set_config('fc.manager_b',:'manager_b',false);
select set_config('fc.collaborator',:'collaborator',false);
select set_config('fc.member_a',:'member_a',false);
create function pg_temp.fc_become(p_user text) returns void language sql as $$
 select set_config('request.jwt.claims',json_build_object('sub',current_setting('fc.'||p_user),
 'role','authenticated','iss','http://127.0.0.1:54321/auth/v1','aud','authenticated')::text,true)
$$;
create function pg_temp.fc_ensure(p_ok boolean,p_message text) returns void language plpgsql as $$
begin if p_ok is not true then raise exception 'FIN-E: %',p_message; end if; end$$;
create function pg_temp.fc_denied(p_sql text) returns void language plpgsql as $$
begin begin execute p_sql; exception when others then return; end;
 raise exception 'FIN-E: unexpectedly allowed %',p_sql; end$$;
grant execute on all functions in schema pg_temp to authenticated;
set local role authenticated;
select pg_temp.fc_become('manager_a');
select public.finance_activate('11111111-1111-4111-8111-111111111111'::uuid);
select pg_temp.fc_ensure((select count(*)>=2 from public.finance_access_candidates('11111111-1111-4111-8111-111111111111'::uuid)),
 'finance administrator can identify active staff');
select pg_temp.fc_denied('select public.finance_access_candidates(''22222222-2222-4222-8222-222222222222''::uuid)');
select public.finance_set_access('11111111-1111-4111-8111-111111111111'::uuid,current_setting('fc.collaborator')::uuid,'tesoureiro',true);
select pg_temp.fc_become('collaborator');
select pg_temp.fc_denied('select public.finance_access_candidates(''11111111-1111-4111-8111-111111111111''::uuid)');
select pg_temp.fc_ensure((select count(*)>=1 from public.finance_contributor_options('11111111-1111-4111-8111-111111111111'::uuid,'Visitante')),
 'treasurer can find optional contributor');
select pg_temp.fc_denied('select public.finance_contributor_options(''22222222-2222-4222-8222-222222222222''::uuid,''Visitante'')');
select pg_temp.fc_become('manager_b');
select pg_temp.fc_denied('select public.finance_access_candidates(''11111111-1111-4111-8111-111111111111''::uuid)');
select pg_temp.fc_denied('select public.finance_contributor_options(''11111111-1111-4111-8111-111111111111''::uuid,''Visitante'')');
select pg_temp.fc_become('member_a');
select pg_temp.fc_denied('select public.finance_contributor_options(''11111111-1111-4111-8111-111111111111''::uuid,''Visitante'')');
rollback;
select 'finance_access_candidates: all checks passed';
