-- Disposable synthetic Auth stack only. Every mutation rolls back.
begin;
select set_config('fb.manager_a',:'manager_a',false);
select set_config('fb.manager_b',:'manager_b',false);
select set_config('fb.collaborator',:'collaborator',false);
select set_config('fb.member_a',:'member_a',false);
create function pg_temp.fb_become(p_name text) returns void language sql as $$
 select set_config('request.jwt.claims',json_build_object('sub',current_setting('fb.'||p_name),
 'role','authenticated','iss','http://127.0.0.1:54321/auth/v1','aud','authenticated')::text,true)
$$;
create function pg_temp.fb_ensure(p_ok boolean,p_message text) returns void language plpgsql as $$
begin if p_ok is not true then raise exception 'FIN-B: %',p_message; end if; end$$;
create function pg_temp.fb_denied(p_sql text) returns void language plpgsql as $$
begin begin execute p_sql; exception when others then return; end;
 raise exception 'FIN-B: unexpectedly allowed %',p_sql; end$$;
grant execute on all functions in schema pg_temp to authenticated,anon;

set local role authenticated;
select pg_temp.fb_become('manager_a');
select public.finance_activate('11111111-1111-4111-8111-111111111111'::uuid);
select public.finance_set_access('11111111-1111-4111-8111-111111111111'::uuid,
 current_setting('fb.collaborator')::uuid,'tesoureiro',true);
select set_config('fb.category_id',(select id::text from public.finance_categories
 where organization_id='11111111-1111-4111-8111-111111111111' and name='Dízimos'),false);
select set_config('fb.entry_id',public.finance_create_entry('11111111-1111-4111-8111-111111111111'::uuid,
 'receita',current_setting('fb.category_id')::uuid,12345::bigint,current_date,'Dízimo sintético',
 '41111111-1111-4111-8111-111111111111'::uuid)::text,false);
select pg_temp.fb_ensure((select amount_cents=12345 from public.finance_entries where id=current_setting('fb.entry_id')::uuid),'exact cents stored');
select pg_temp.fb_ensure((select count(*)=1 from public.finance_entry_events where entry_id=current_setting('fb.entry_id')::uuid),'creation audited');
select pg_temp.fb_ensure((select total_cents='12345' from public.finance_period_summary('11111111-1111-4111-8111-111111111111'::uuid,current_date,current_date+1)),'report uses exact integer total');
select pg_temp.fb_ensure((select contributor_name='Visitante Alfa Um' from public.finance_list_entries(
 '11111111-1111-4111-8111-111111111111'::uuid,current_date,current_date+1)),'administrator sees optional contributor');
select pg_temp.fb_ensure((select contributor_name='Visitante Alfa Um' from public.finance_export_rows(
 '11111111-1111-4111-8111-111111111111'::uuid,true,'Revisão nominal sintética',current_date,current_date+1)),'admin can export nominal');
select pg_temp.fb_denied(format('select public.finance_create_entry(%L::uuid,%L,%L::uuid,100::bigint,current_date,%L,%L::uuid)',
 '11111111-1111-4111-8111-111111111111','receita',current_setting('fb.category_id'),'cross tenant person',
 '42222222-2222-4222-8222-222222222222'));
select pg_temp.fb_denied('select public.finance_create_entry(''22222222-2222-4222-8222-222222222222''::uuid,''receita'',gen_random_uuid(),100::bigint,current_date)');
select pg_temp.fb_denied('update public.finance_entries set amount_cents=1 where id='''||current_setting('fb.entry_id')||'''::uuid');
select public.finance_save_settings('11111111-1111-4111-8111-111111111111'::uuid,
 'igreja@example.invalid','email','Instrução sintética',true);
select pg_temp.fb_ensure((select count(*)=1 from public.finance_settings_events where organization_id='11111111-1111-4111-8111-111111111111'),'Pix change audited');
select public.finance_record_export('11111111-1111-4111-8111-111111111111'::uuid,true,
 'Auditoria sintética nominal',(current_date-interval '1 month')::date,current_date+1);
select pg_temp.fb_ensure((select count(*)=2 from public.finance_export_audit where nominal),'both nominal exports audited');

select pg_temp.fb_become('collaborator');
select pg_temp.fb_ensure((select contributor_name is null from public.finance_list_entries(
 '11111111-1111-4111-8111-111111111111'::uuid,current_date,current_date+1)),'treasurer history hides contributor');
select pg_temp.fb_denied('select public.finance_save_settings(''11111111-1111-4111-8111-111111111111''::uuid,''outra@example.invalid'',''email'','''',true)');
select pg_temp.fb_denied('select public.finance_record_export(''11111111-1111-4111-8111-111111111111''::uuid,true,''Exportação nominal'',current_date-1,current_date+1)');
select public.finance_record_export('11111111-1111-4111-8111-111111111111'::uuid,false,
 'Exportação sintética anônima',current_date-1,current_date+1);
select pg_temp.fb_ensure((select contributor_name is null from public.finance_export_rows(
 '11111111-1111-4111-8111-111111111111'::uuid,false,'Exportação sem identificação',current_date,current_date+1)),'treasurer export omits name');
select pg_temp.fb_denied(format('select public.finance_correct_entry(%L::uuid,%L::uuid,%L,%L::uuid,0::bigint,current_date,%L,null,%L)',
 '11111111-1111-4111-8111-111111111111',current_setting('fb.entry_id'),'receita',current_setting('fb.category_id'),'valor inválido','Correção sintética'));
select set_config('fb.replacement_id',public.finance_correct_entry('11111111-1111-4111-8111-111111111111'::uuid,
 current_setting('fb.entry_id')::uuid,'receita',current_setting('fb.category_id')::uuid,
 12500::bigint,current_date,'Dízimo corrigido',null,'Valor digitado incorretamente')::text,false);
select pg_temp.fb_ensure((select status='anulado' from public.finance_entries where id=current_setting('fb.entry_id')::uuid),'original voided');
select pg_temp.fb_ensure((select amount_cents=12500 and correction_of_id=current_setting('fb.entry_id')::uuid
 from public.finance_entries where id=current_setting('fb.replacement_id')::uuid),'replacement linked with exact amount');
select pg_temp.fb_ensure((select count(*)=3 from public.finance_entry_events),'correction events retained');
select pg_temp.fb_become('manager_a');
select pg_temp.fb_ensure((select contributor_name='Visitante Alfa Um' from public.finance_list_entries(
 '11111111-1111-4111-8111-111111111111'::uuid,current_date,current_date+1)
 where id=current_setting('fb.replacement_id')::uuid),'correction retains optional contributor');
select pg_temp.fb_become('collaborator');
select pg_temp.fb_denied(format('select public.finance_void_entry(%L::uuid,%L::uuid,%L)',
 '11111111-1111-4111-8111-111111111111',current_setting('fb.entry_id'),'duplicada'));
select public.finance_void_entry('11111111-1111-4111-8111-111111111111'::uuid,
 current_setting('fb.replacement_id')::uuid,'Lançamento duplicado');
select pg_temp.fb_ensure((select count(*)=0 from public.finance_entries where status='lancado'),'void removes amount from results');

select pg_temp.fb_become('manager_b');
select public.finance_activate('22222222-2222-4222-8222-222222222222'::uuid);
select pg_temp.fb_ensure((select count(*)=0 from public.finance_entries),'other church sees no entries');
select pg_temp.fb_denied(format('select public.finance_void_entry(%L::uuid,%L::uuid,%L)',
 '22222222-2222-4222-8222-222222222222',current_setting('fb.entry_id'),'cross tenant'));
select pg_temp.fb_become('member_a');
select pg_temp.fb_ensure((select count(*)=0 from public.finance_entries),'member sees no entries');
select pg_temp.fb_denied('select public.finance_create_entry(''11111111-1111-4111-8111-111111111111''::uuid,''receita'',gen_random_uuid(),100::bigint,current_date)');
rollback;
select 'finance_operations: all checks passed';
