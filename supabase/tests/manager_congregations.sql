-- Disposable Auth stack only. Every write is rolled back. Synthetic data only.
-- Manager congregation self-service: only the gestor of THAT organization writes; history is preserved; every change is audited.
begin;
select set_config('mc.manager_a',:'manager_a',false);
select set_config('mc.manager_b',:'manager_b',false);
select set_config('mc.collaborator',:'collaborator',false);
select set_config('mc.member_a',:'member_a',false);
create function pg_temp.become(p_name text) returns void language sql as $$
 select set_config('request.jwt.claims',json_build_object(
  'sub',current_setting('mc.'||p_name),'role','authenticated',
  'iss','http://127.0.0.1:54321/auth/v1','aud','authenticated')::text,true)
$$;
create function pg_temp.ensure(p_value boolean,p_message text) returns void language plpgsql as $$
begin if p_value is not true then raise exception 'MC: %',p_message; end if; end$$;
create function pg_temp.denied(p_sql text) returns void language plpgsql as $$
begin
 begin execute p_sql; exception when others then return; end;
 raise exception 'MC: unexpectedly allowed %',p_sql;
end$$;
grant execute on all functions in schema pg_temp to authenticated,anon;

set local role authenticated;
do $$
declare alpha constant uuid:='11111111-1111-4111-8111-111111111111';
 beta constant uuid:='22222222-2222-4222-8222-222222222222';
 alpha_seed constant uuid:='31111111-1111-4111-8111-111111111111';
 beta_seed constant uuid:='32222222-2222-4222-8222-222222222222';
 new_id uuid;
begin
 -- Manager of alpha creates, edits, deactivates and reactivates.
 perform pg_temp.become('manager_a');
 new_id:=public.manager_save_congregation(alpha,null,'  Alfa Norte  ','Curitiba','pr');
 perform pg_temp.ensure((select name||'|'||city||'|'||state||'|'||active from public.congregations where id=new_id)='Alfa Norte|Curitiba|PR|true','created normalized');
 perform pg_temp.ensure(public.manager_save_congregation(alpha,new_id,'Alfa Norte Renomeada',null,null)=new_id,'edit keeps the id');
 perform pg_temp.ensure((select name from public.congregations where id=new_id)='Alfa Norte Renomeada','edited');
 perform pg_temp.denied(format('select public.manager_save_congregation(%L,null,%L)',alpha,' alfa norte renomeada '));       -- duplicate, case/space-insensitive
 perform pg_temp.denied(format('select public.manager_save_congregation(%L,null,%L)',alpha,repeat('x',161)));                 -- too long
 perform pg_temp.denied(format('select public.manager_save_congregation(%L,null,%L)',alpha,'   '));                          -- blank
 perform pg_temp.denied(format('select public.manager_save_congregation(%L,null,%L,null,%L)',alpha,'Estado Ruim','BRA'));
 perform public.manager_set_congregation_active(alpha,new_id,false);
 perform pg_temp.ensure((select not active from public.congregations where id=new_id),'deactivated');
 perform public.manager_set_congregation_active(alpha,new_id,false);                                                         -- idempotent
 perform public.manager_set_congregation_active(alpha,alpha_seed,false);
 perform pg_temp.ensure((select count(*) from public.people where congregation_id=alpha_seed)=2,'deactivation preserves the people linked to it');
 perform pg_temp.ensure((select count(*) from public.congregations where id=alpha_seed)=1,'deactivation never deletes');
 perform public.manager_set_congregation_active(alpha,alpha_seed,true);
 perform pg_temp.ensure((select active from public.congregations where id=alpha_seed),'reactivated');
 -- Audit: created, updated, deactivated (once, idempotent repeat is not logged), activated.
 perform pg_temp.ensure((select count(*) from public.congregation_audit_log where congregation_id=new_id and action in ('created','updated','deactivated'))=3,'audit trail for the new congregation');
 perform pg_temp.ensure((select count(*) from public.congregation_audit_log where congregation_id=new_id and action='deactivated')=1,'idempotent repeat is not audited twice');
 perform pg_temp.ensure((select count(*) from public.congregation_audit_log where congregation_id=alpha_seed and action in ('deactivated','activated'))=2,'seed toggles audited');
 perform pg_temp.ensure((select count(*) from public.congregation_audit_log where actor_id is null)=0,'every entry has an actor');
 -- Cross-tenant: manager of alpha (also gestor of beta in the seed) cannot move a beta row through alpha, nor an alpha row through beta.
 perform pg_temp.denied(format('select public.manager_save_congregation(%L,%L,%L)',alpha,beta_seed,'Sequestrada'));
 perform pg_temp.denied(format('select public.manager_set_congregation_active(%L,%L,false)',alpha,beta_seed));
 perform pg_temp.denied(format('select public.manager_save_congregation(%L,%L,%L)',beta,alpha_seed,'Sequestrada'));
 perform pg_temp.denied(format('select public.manager_set_congregation_active(%L,%L,false)',beta,alpha_seed));

 -- Manager of beta only: no access to alpha at all, and cannot read alpha audit.
 perform pg_temp.become('manager_b');
 perform pg_temp.denied(format('select public.manager_save_congregation(%L,null,%L)',alpha,'Invasora'));
 perform pg_temp.denied(format('select public.manager_save_congregation(%L,%L,%L)',alpha,alpha_seed,'Invasora'));
 perform pg_temp.denied(format('select public.manager_set_congregation_active(%L,%L,false)',alpha,alpha_seed));
 perform pg_temp.ensure((select count(*) from public.congregation_audit_log where organization_id=alpha)=0,'beta manager cannot read alpha audit');
 perform pg_temp.ensure((select count(*) from public.congregations where organization_id=alpha)=0,'beta manager cannot read alpha congregations');
 new_id:=public.manager_save_congregation(beta,null,'Alfa Norte Renomeada');   -- the same name in ANOTHER church is fine
 perform pg_temp.ensure(new_id is not null,'same name in another organization');

 -- Collaborator (role without management): denied for writes; cannot read the audit.
 perform pg_temp.become('collaborator');
 perform pg_temp.denied(format('select public.manager_save_congregation(%L,null,%L)',alpha,'Colaborador'));
 perform pg_temp.denied(format('select public.manager_save_congregation(%L,%L,%L)',alpha,alpha_seed,'Colaborador'));
 perform pg_temp.denied(format('select public.manager_set_congregation_active(%L,%L,false)',alpha,alpha_seed));
 perform pg_temp.ensure((select count(*) from public.congregation_audit_log)=0,'collaborator cannot read the audit');
 -- Direct DML stays closed for everyone.
 perform pg_temp.denied(format('insert into public.congregations(organization_id,name) values (%L,%L)',alpha,'Direta'));
 perform pg_temp.denied(format('update public.congregations set active=false where id=%L',alpha_seed));
 perform pg_temp.denied(format('insert into public.congregation_audit_log(organization_id,congregation_id,actor_id,action) values (%L,%L,%L,%L)',alpha,alpha_seed,current_setting('mc.collaborator'),'created'));

 -- A member (no membership) and an anonymous caller are refused.
 perform pg_temp.become('member_a');
 perform pg_temp.denied(format('select public.manager_save_congregation(%L,null,%L)',alpha,'Membro'));
 perform pg_temp.denied(format('select public.manager_set_congregation_active(%L,%L,false)',alpha,alpha_seed));
end$$;
reset role;
set local role anon;
do $$ begin
 perform pg_temp.denied(format('select public.manager_save_congregation(%L,null,%L)','11111111-1111-4111-8111-111111111111','Anonimo'));
end$$;
reset role;
\echo manager_congregations: all checks passed
rollback;
