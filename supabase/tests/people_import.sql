-- Disposable Auth stack only. Every write is rolled back. Synthetic data only.
begin;
select set_config('pi.manager_a',:'manager_a',false);
select set_config('pi.manager_b',:'manager_b',false);
select set_config('pi.collaborator',:'collaborator',false);
create function pg_temp.become(p_name text) returns void language sql as $$
 select set_config('request.jwt.claims',json_build_object(
  'sub',current_setting('pi.'||p_name),'role','authenticated',
  'iss','http://127.0.0.1:54321/auth/v1','aud','authenticated')::text,true)
$$;
create function pg_temp.ensure(p_value boolean,p_message text) returns void language plpgsql as $$
begin if p_value is not true then raise exception 'PI: %',p_message; end if; end$$;
create function pg_temp.denied(p_sql text) returns void language plpgsql as $$
begin
 begin execute p_sql; exception when others then return; end;
 raise exception 'PI: unexpectedly allowed %',p_sql;
end$$;
create function pg_temp.line(p_line int,p_name text,p_phone text,p_allow boolean,p_confirm boolean default false,
  p_congregation text default '31111111-1111-4111-8111-111111111111') returns jsonb language sql as $$
 select jsonb_build_object('line',p_line,'name',p_name,'status','membro','congregation_id',p_congregation,'phone',p_phone,
  'email',null,'birth_date','1990-03-05','allow_whatsapp',p_allow,'confirm_duplicate',p_confirm)
$$;
create function pg_temp.outbox() returns bigint language sql security definer as $$select count(*) from public.communication_outbox$$;
grant execute on all functions in schema pg_temp to authenticated,anon;

set local role authenticated;
do $$
declare alpha constant uuid:='11111111-1111-4111-8111-111111111111';
 beta constant uuid:='22222222-2222-4222-8222-222222222222';
 batch constant uuid:='91111111-1111-4111-8111-111111111111';
 template uuid; person uuid; before bigint; result jsonb; found_contacts jsonb; people_before bigint; rows jsonb;
begin
 perform pg_temp.become('manager_a');
 template:=public.save_communication_template(null,alpha,'Boas-vindas importacao','boas-vindas','Olá, {nome}!',true);
 perform public.save_flow_automation(null,alpha,'Novo membro importacao','novo_membro','todos',template,'acolhimento',0,null,null,true);
 before:=pg_temp.outbox();

 rows:=jsonb_build_array(
  pg_temp.line(2,'Pessoa Importada Um','+5511999990001',true),
  pg_temp.line(3,'Pessoa Importada Dois','+5511999990002',false),
  pg_temp.line(4,'Pessoa Sem Telefone',null,true),
  pg_temp.line(5,'Familia Mesmo Telefone','+5511999990001',true),
  pg_temp.line(6,'   ','+5511999990006',true));
 result:=public.import_people(batch,alpha,'sintetico.csv',true,rows);
 perform pg_temp.ensure((result->>'imported')::int=3,'three lines imported');
 perform pg_temp.ensure(result->'skipped' @> '[{"line":5,"reason":"duplicate"},{"line":6,"reason":"invalid"}]','duplicate and invalid reported');
 perform pg_temp.ensure(pg_temp.outbox()=before,'import never dispatches welcome automations');
 perform pg_temp.ensure((select count(*) from public.communication_preferences c join public.people p on p.id=c.person_id where p.name='Pessoa Importada Um' and c.allowed)=3,'consent for the three purposes');
 perform pg_temp.ensure((select count(*) from public.communication_preferences c join public.people p on p.id=c.person_id where p.name in ('Pessoa Importada Dois','Pessoa Sem Telefone'))=0,'no consent when refused or without phone');
 perform pg_temp.ensure((select birth_date='1990-03-05' and imported_at is not null from public.people where name='Pessoa Importada Um'),'birth date and mark stored');
 perform pg_temp.ensure((select count(*) from public.people_audit_log where action='person_imported' and details->>'import_id'=batch::text)=3,'audit per person');
 perform pg_temp.ensure((select count(*) from public.people_audit_log where details->>'source'='import' and details->>'import_id'=batch::text)=3,'consent origin audited');

 found_contacts:=public.find_existing_contacts(alpha,array['+5511999990001','+5511000000000'],array[]::text[]);
 perform pg_temp.ensure(found_contacts->'phones'='["+5511999990001"]'::jsonb and found_contacts->'emails'='[]'::jsonb,'existing contacts found');
 people_before:=(select count(*) from public.people where organization_id=alpha);
 perform pg_temp.ensure(public.import_people(batch,alpha,'sintetico.csv',true,rows)=result,'same id returns the same answer');
 perform pg_temp.ensure((select count(*) from public.people where organization_id=alpha)=people_before,'same id inserts nothing');

 select id into person from public.people where name='Pessoa Importada Dois';
 perform public.set_communication_consent(person,alpha,'acolhimento',false);
 perform public.set_communication_consent(person,alpha,'acolhimento',true);
 perform pg_temp.ensure(pg_temp.outbox()=before,'later consent does not welcome an imported person');

 result:=public.import_people(gen_random_uuid(),alpha,'s.csv',true,jsonb_build_array(pg_temp.line(2,'Repetido Confirmado','+5511999990001',false,true)));
 perform pg_temp.ensure((result->>'imported')::int=1,'confirmed duplicate is imported');
 result:=public.import_people(gen_random_uuid(),alpha,'s.csv',false,jsonb_build_array(pg_temp.line(2,'Sem Declaracao','+5511999990007',true)));
 perform pg_temp.ensure((select count(*) from public.communication_preferences c join public.people p on p.id=c.person_id where p.name='Sem Declaracao')=0,'no declaration, no consent');
 result:=public.import_people(gen_random_uuid(),alpha,'s.csv',true,jsonb_build_array(pg_temp.line(2,'Outra Congregacao','+5511999990008',true,false,'32222222-2222-4222-8222-222222222222')));
 perform pg_temp.ensure((result->>'imported')::int=0,'congregation of another church is refused');

 -- Control: a person created the normal way still enters the automation.
 perform public.save_person(null,alpha,'Cadastro Manual','membro','31111111-1111-4111-8111-111111111111','+5511999990009',null,null);
 perform pg_temp.ensure(pg_temp.outbox()>before,'manual sign-up still dispatches');

 select id into person from public.people where name='Cadastro Manual';
 perform public.set_person_birth_date(person,alpha,'1985-12-23');
 perform pg_temp.ensure((select birth_date from public.people where id=person)='1985-12-23','birth date saved');
 perform pg_temp.denied(format('select public.set_person_birth_date(%L,%L,%L)',person,alpha,(current_date+1)::text));

 perform pg_temp.denied(format('select public.import_people(gen_random_uuid(),%L,%L,true,(select jsonb_agg(pg_temp.line(g,%L,null,false)) from generate_series(1,2001) g))',alpha,'s.csv','Lote Grande'));
 perform pg_temp.become('collaborator');
 perform pg_temp.denied(format('select public.find_existing_contacts(%L,%L,%L)',alpha,'{+5511999990001}','{}'));
 perform pg_temp.denied(format('select public.import_people(gen_random_uuid(),%L,%L,true,%L)',alpha,'s.csv',jsonb_build_array(pg_temp.line(2,'Colaborador',null,false))));
 perform pg_temp.ensure((select count(*) from public.people_imports)=0,'collaborator cannot read imports');
 perform pg_temp.become('manager_b');
 perform pg_temp.denied(format('select public.import_people(gen_random_uuid(),%L,%L,true,%L)',alpha,'s.csv',jsonb_build_array(pg_temp.line(2,'Invasor',null,false))));
 perform pg_temp.denied(format('select public.import_people(%L,%L,%L,true,%L)',batch,beta,'s.csv',jsonb_build_array(pg_temp.line(2,'Id De Outra',null,false))));
end$$;
reset role;
set local role anon;
do $$ begin
 perform pg_temp.denied($q$select public.import_people(gen_random_uuid(),'11111111-1111-4111-8111-111111111111','s.csv',true,'[]')$q$);
end$$;
reset role;
\echo people_import: all checks passed
rollback;
