-- Sprint 2A: Koinon Flow. Local-only until the security and operational review is complete.
-- No pg_cron job, pg_net call, provider credential, or real outbound delivery is activated here.

-- Extend the Sprint 1 validator without changing any existing consent purpose.
create or replace function koinon_private.validate_communication_template(p_name text,p_purpose text,p_body text) returns void language plpgsql security definer set search_path='' as $$
declare v_variable text[]; v_remainder text;
begin
 if char_length(trim(coalesce(p_name,''))) not between 3 and 100 then raise exception 'invalid template name'; end if;
 if p_purpose not in ('boas-vindas','lembrete-de-culto','acompanhamento-de-visitante','convite-para-evento','aniversario') then raise exception 'invalid template purpose'; end if;
 if char_length(trim(coalesce(p_body,''))) not between 1 and 1200 then raise exception 'invalid template body'; end if;
 for v_variable in select regexp_matches(p_body,$re$\{([^{}]+)\}$re$,'g') loop
  if v_variable[1] not in ('nome','primeiro_nome','nome_completo','igreja','congregacao','data','hora','evento') then raise exception 'unsupported template variable'; end if;
 end loop;
 v_remainder:=regexp_replace(p_body,$re$\{(nome|primeiro_nome|nome_completo|igreja|congregacao|data|hora|evento)\}$re$,'','g');
 if v_remainder ~ '[{}]' then raise exception 'malformed template variable'; end if;
end$$;

create table public.communication_automations(
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id),
 name text not null check(char_length(trim(name)) between 3 and 120),
 trigger_type text not null check(trigger_type in ('novo_visitante','novo_membro','programado','tarefa_proxima')),
 recipient_status text not null default 'todos' check(recipient_status in ('visitante','membro','todos')),
 template_id uuid not null,
 consent_purpose text not null check(consent_purpose in ('acolhimento','eventos','comunicados')),
 delay_minutes integer not null default 0 check(delay_minutes between 0 and 10080),
 send_time time,
 scheduled_at timestamptz,
 timezone text not null default 'America/Sao_Paulo' check(timezone='America/Sao_Paulo'),
 provider text not null default 'simulado' check(provider in ('simulado','whatsapp_cloud','waha')),
 active boolean not null default false,
 created_by uuid not null references auth.users(id),
 updated_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(organization_id,id),
 foreign key(organization_id,template_id) references public.communication_templates(organization_id,id)
);
alter table public.communication_automations add column next_run_at timestamptz;
create table public.communication_outbox(
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id),
 automation_id uuid,
 template_id uuid not null,
 person_id uuid not null,
 purpose text not null check(purpose in ('acolhimento','eventos','comunicados')),
 provider text not null check(provider in ('simulado','whatsapp_cloud','waha')),
 rendered_body text not null check(char_length(trim(rendered_body)) between 1 and 1200),
 scheduled_at timestamptz not null,
 status text not null default 'agendada' check(status in ('agendada','pendente','processando','simulada','enviada','entregue','falhou','cancelada','bloqueada_por_consentimento','resultado_incerto')),
 attempts integer not null default 0 check(attempts between 0 and 5),
 idempotency_key text not null check(char_length(idempotency_key)=64),
 provider_message_id text,
 locked_at timestamptz,
 last_error text,
 processed_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(organization_id,id),
 unique(organization_id,idempotency_key),
 foreign key(organization_id,automation_id) references public.communication_automations(organization_id,id),
 foreign key(organization_id,template_id) references public.communication_templates(organization_id,id),
 foreign key(organization_id,person_id) references public.people(organization_id,id)
);
create table public.communication_delivery_attempts(
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id),
 outbox_id uuid not null,
 attempt integer not null check(attempt>=0),
 outcome text not null check(outcome in ('scheduled','claimed','simulated','sent','failed','cancelled','blocked','unknown')),
 details jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 foreign key(organization_id,outbox_id) references public.communication_outbox(organization_id,id)
);
create table public.communication_automation_audit_log(
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id),
 automation_id uuid not null,
 actor_user_id uuid references auth.users(id),
 action text not null check(action in ('automation_created','automation_updated','automation_duplicated','automation_activated','automation_paused','message_cancelled','processor_ran')),
 details jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 foreign key(organization_id,automation_id) references public.communication_automations(organization_id,id)
);
alter table public.communication_automations enable row level security;
alter table public.communication_outbox enable row level security;
alter table public.communication_delivery_attempts enable row level security;
alter table public.communication_automation_audit_log enable row level security;
revoke all on public.communication_automations,public.communication_outbox,public.communication_delivery_attempts,public.communication_automation_audit_log from public,anon,authenticated;
grant select on public.communication_automations,public.communication_outbox,public.communication_delivery_attempts,public.communication_automation_audit_log to authenticated;
create policy communication_automations_manager_read on public.communication_automations for select to authenticated using(koinon_private.has_active_membership(organization_id,'gestor'));
create policy communication_outbox_manager_read on public.communication_outbox for select to authenticated using(koinon_private.has_active_membership(organization_id,'gestor'));
create policy communication_delivery_attempts_manager_read on public.communication_delivery_attempts for select to authenticated using(koinon_private.has_active_membership(organization_id,'gestor'));
create policy communication_automation_audit_manager_read on public.communication_automation_audit_log for select to authenticated using(koinon_private.has_active_membership(organization_id,'gestor'));
create index communication_automations_ready_idx on public.communication_automations(organization_id,active,trigger_type,next_run_at) where active;
create index communication_outbox_due_idx on public.communication_outbox(status,scheduled_at,id) where status in ('agendada','pendente');
create index communication_outbox_person_idx on public.communication_outbox(organization_id,person_id,created_at desc);
create index communication_delivery_outbox_idx on public.communication_delivery_attempts(organization_id,outbox_id,created_at desc);

create or replace function koinon_private.flow_render(p_template_id uuid,p_person_id uuid,p_organization_id uuid,p_scheduled_at timestamptz) returns text language plpgsql security definer set search_path='' as $$
declare v_body text; v_name text; v_org text; v_congregation text;
begin
 select t.body,p.name,o.name,c.name into v_body,v_name,v_org,v_congregation from public.communication_templates t join public.people p on p.id=p_person_id and p.organization_id=p_organization_id join public.organizations o on o.id=p_organization_id left join public.congregations c on c.id=p.congregation_id and c.organization_id=p.organization_id where t.id=p_template_id and t.organization_id=p_organization_id;
 if v_body is null or v_name is null then raise exception 'flow render source unavailable'; end if;
 return replace(replace(replace(replace(replace(replace(replace(replace(v_body,'{primeiro_nome}',split_part(trim(v_name),' ',1)),'{nome_completo}',v_name),'{nome}',split_part(trim(v_name),' ',1)),'{igreja}',v_org),'{congregacao}',coalesce(v_congregation,'Comunidade')),'{data}',to_char(p_scheduled_at at time zone 'America/Sao_Paulo','DD/MM/YYYY')),'{hora}',to_char(p_scheduled_at at time zone 'America/Sao_Paulo','HH24:MI')),'{evento}','nosso encontro');
end$$;
create or replace function koinon_private.flow_schedule_at(p_delay integer,p_send_time time,p_timezone text) returns timestamptz language plpgsql security definer set search_path='' as $$
declare v_local timestamp; v_target timestamp;
begin
 v_local:=(now() at time zone p_timezone)+make_interval(mins=>p_delay);
 if p_send_time is null then return v_local at time zone p_timezone; end if;
 v_target:=v_local::date+p_send_time;
 if v_target<v_local then v_target:=v_target+interval '1 day'; end if;
 return v_target at time zone p_timezone;
end$$;
create or replace function koinon_private.flow_enqueue(p_automation_id uuid,p_person_id uuid,p_source text,p_scheduled_at timestamptz default null) returns uuid language plpgsql security definer set search_path='' as $$
declare a public.communication_automations%rowtype; v_allowed boolean; v_template_active boolean; v_person_status text; v_archived boolean; v_org_active boolean; v_status text; v_id uuid; v_schedule timestamptz; v_key text;
begin
 select * into a from public.communication_automations where id=p_automation_id for update; if not found or not a.active then return null; end if;
 select p.status='arquivado',p.status,o.status='active',coalesce(pref.allowed,false),t.active into v_archived,v_person_status,v_org_active,v_allowed,v_template_active from public.people p join public.organizations o on o.id=p.organization_id join public.communication_templates t on t.id=a.template_id and t.organization_id=a.organization_id left join public.communication_preferences pref on pref.organization_id=p.organization_id and pref.person_id=p.id and pref.channel='whatsapp' and pref.purpose=a.consent_purpose where p.id=p_person_id and p.organization_id=a.organization_id;
 if v_person_status is null then return null; end if;
 if a.recipient_status<>'todos' and a.recipient_status<>v_person_status then return null; end if;
 if exists(select 1 from public.communication_outbox recent where recent.organization_id=a.organization_id and recent.person_id=p_person_id and recent.purpose=a.consent_purpose and recent.created_at>now()-interval '6 hours' and recent.status not in ('cancelada','bloqueada_por_consentimento','falhou')) then return null; end if;
 v_schedule:=coalesce(p_scheduled_at,koinon_private.flow_schedule_at(a.delay_minutes,a.send_time,a.timezone));
 v_status:=case when v_org_active and not v_archived and v_allowed and v_template_active then 'agendada' else 'bloqueada_por_consentimento' end;
 v_key:=encode(extensions.digest(a.id::text||':'||p_person_id::text||':'||p_source,'sha256'),'hex');
 insert into public.communication_outbox(organization_id,automation_id,template_id,person_id,purpose,provider,rendered_body,scheduled_at,status,idempotency_key,last_error) values(a.organization_id,a.id,a.template_id,p_person_id,a.consent_purpose,a.provider,koinon_private.flow_render(a.template_id,p_person_id,a.organization_id,v_schedule),v_schedule,v_status,v_key,case when v_status='bloqueada_por_consentimento' then 'consent_or_person_or_organization_blocked' else null end) on conflict(organization_id,idempotency_key) do update set status=case when communication_outbox.status='bloqueada_por_consentimento' and excluded.status='agendada' then 'agendada' else communication_outbox.status end,scheduled_at=case when communication_outbox.status='bloqueada_por_consentimento' and excluded.status='agendada' then excluded.scheduled_at else communication_outbox.scheduled_at end,updated_at=now() returning id into v_id;
 if v_id is not null then insert into public.communication_delivery_attempts(organization_id,outbox_id,attempt,outcome,details) values(a.organization_id,v_id,0,case when v_status='agendada' then 'scheduled' else 'blocked' end,jsonb_build_object('source',p_source)); end if;
 return v_id;
end$$;
create or replace function koinon_private.flow_dispatch_person(p_organization_id uuid,p_person_id uuid,p_trigger text,p_source text) returns integer language plpgsql security definer set search_path='' as $$
declare v_automation record; total integer:=0;
begin
 for v_automation in select automation.id from public.communication_automations automation join public.people p on p.id=p_person_id and p.organization_id=p_organization_id where automation.organization_id=p_organization_id and automation.active and automation.trigger_type=p_trigger and (automation.recipient_status='todos' or automation.recipient_status=p.status) loop if koinon_private.flow_enqueue(v_automation.id,p_person_id,p_source) is not null then total:=total+1; end if; end loop; return total;
end$$;
create or replace function koinon_private.flow_people_trigger() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='visitante' then perform koinon_private.flow_dispatch_person(new.organization_id,new.id,'novo_visitante','person:'||new.id::text||':created'); elsif new.status='membro' then perform koinon_private.flow_dispatch_person(new.organization_id,new.id,'novo_membro','person:'||new.id::text||':created'); end if; return new;
end$$;
create or replace function koinon_private.flow_consent_trigger() returns trigger language plpgsql security definer set search_path='' as $$
declare p record;
begin
 select * into p from public.people where id=new.person_id and organization_id=new.organization_id; if not found then return new; end if;
 if new.allowed then
  if p.status='visitante' then perform koinon_private.flow_dispatch_person(new.organization_id,new.person_id,'novo_visitante','person:'||new.person_id::text||':created'); elsif p.status='membro' then perform koinon_private.flow_dispatch_person(new.organization_id,new.person_id,'novo_membro','person:'||new.person_id::text||':created'); end if;
 else
  update public.communication_outbox set status='bloqueada_por_consentimento',last_error='consent_revoked',updated_at=now() where organization_id=new.organization_id and person_id=new.person_id and purpose=new.purpose and status in ('agendada','pendente');
 end if; return new;
end$$;
drop trigger if exists flow_people_created on public.people;
create trigger flow_people_created after insert on public.people for each row execute function koinon_private.flow_people_trigger();
drop trigger if exists flow_consent_changed on public.communication_preferences;
create trigger flow_consent_changed after insert or update of allowed on public.communication_preferences for each row execute function koinon_private.flow_consent_trigger();

create or replace function koinon_private.flow_prepare_due(p_limit integer default 100,p_organization_id uuid default null) returns integer language plpgsql security definer set search_path='' as $$
declare a record; p record; total integer:=0;
begin
 if p_limit not between 1 and 500 then raise exception 'invalid flow limit'; end if;
 for a in select * from public.communication_automations where active and trigger_type='tarefa_proxima' and (p_organization_id is null or organization_id=p_organization_id) loop
  for p in select distinct t.person_id,t.id,t.due_date from public.care_tasks t join public.people person on person.id=t.person_id and person.organization_id=t.organization_id where t.organization_id=a.organization_id and t.status='pendente' and t.due_date between current_date and current_date+1 and (a.recipient_status='todos' or person.status=a.recipient_status) order by t.due_date,t.id limit p_limit loop perform koinon_private.flow_enqueue(a.id,p.person_id,'task:'||p.id::text||':'||p.due_date::text,(p.due_date::timestamp+coalesce(a.send_time,'09:00'::time)) at time zone a.timezone); total:=total+1; end loop;
 end loop;
 for a in select * from public.communication_automations where active and trigger_type='programado' and next_run_at is not null and next_run_at<=now() and (p_organization_id is null or organization_id=p_organization_id) loop
  for p in select p.id from public.people p join public.communication_preferences pref on pref.organization_id=p.organization_id and pref.person_id=p.id and pref.channel='whatsapp' and pref.purpose=a.consent_purpose and pref.allowed where p.organization_id=a.organization_id and p.status<>'arquivado' and (a.recipient_status='todos' or p.status=a.recipient_status) limit p_limit loop perform koinon_private.flow_enqueue(a.id,p.id,'scheduled:'||a.id::text||':'||a.next_run_at::text,a.next_run_at); total:=total+1; end loop;
  update public.communication_automations set next_run_at=null,updated_at=now() where id=a.id;
 end loop;
 return total;
end$$;
create or replace function koinon_private.flow_simulate(p_organization_id uuid,p_limit integer default 20) returns integer language plpgsql security definer set search_path='' as $$
declare o public.communication_outbox%rowtype; total integer:=0; v_allowed boolean; v_valid boolean;
begin
 perform koinon_private.assert_people_manager(p_organization_id); if p_limit not between 1 and 100 then raise exception 'invalid simulation limit'; end if;
 perform koinon_private.flow_prepare_due(p_limit,p_organization_id);
 for o in select * from public.communication_outbox where organization_id=p_organization_id and status in ('agendada','pendente') and scheduled_at<=now() and provider='simulado' order by scheduled_at,id limit p_limit for update skip locked loop
  select coalesce(pref.allowed,false),p.status<>'arquivado' and org.status='active' into v_allowed,v_valid from public.people p join public.organizations org on org.id=p.organization_id left join public.communication_preferences pref on pref.organization_id=p.organization_id and pref.person_id=p.id and pref.channel='whatsapp' and pref.purpose=o.purpose where p.id=o.person_id and p.organization_id=o.organization_id;
  if not v_allowed or not v_valid then update public.communication_outbox set status='bloqueada_por_consentimento',last_error='consent_revalidated_before_processing',updated_at=now() where id=o.id; insert into public.communication_delivery_attempts(organization_id,outbox_id,attempt,outcome,details) values(o.organization_id,o.id,o.attempts,'blocked','{}'); continue; end if;
  update public.communication_outbox set status='processando',attempts=attempts+1,locked_at=now(),updated_at=now() where id=o.id returning * into o;
  insert into public.communication_delivery_attempts(organization_id,outbox_id,attempt,outcome) values(o.organization_id,o.id,o.attempts,'claimed');
  update public.communication_outbox set status='simulada',provider_message_id='sim_'||o.id::text,processed_at=now(),locked_at=null,updated_at=now() where id=o.id;
  insert into public.communication_delivery_attempts(organization_id,outbox_id,attempt,outcome,details) values(o.organization_id,o.id,o.attempts,'simulated',jsonb_build_object('provider','simulado')); total:=total+1;
 end loop;
 insert into public.communication_automation_audit_log(organization_id,automation_id,actor_user_id,action,details) select p_organization_id,a.id,auth.uid(),'processor_ran',jsonb_build_object('simulated',total) from public.communication_automations a where a.organization_id=p_organization_id limit 1;
 return total;
end$$;
create or replace function koinon_private.save_flow_automation(p_automation_id uuid,p_organization_id uuid,p_name text,p_trigger text,p_recipient_status text,p_template_id uuid,p_consent_purpose text,p_delay_minutes integer,p_send_time time,p_scheduled_at timestamptz,p_active boolean) returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_action text; v_next timestamptz;
begin
 perform koinon_private.assert_people_manager(p_organization_id);
 if char_length(trim(coalesce(p_name,''))) not between 3 and 120 or p_trigger not in ('novo_visitante','novo_membro','programado','tarefa_proxima') or p_recipient_status not in ('visitante','membro','todos') or p_consent_purpose not in ('acolhimento','eventos','comunicados') or p_delay_minutes not between 0 and 10080 then raise exception 'invalid automation'; end if;
 if not exists(select 1 from public.communication_templates where id=p_template_id and organization_id=p_organization_id) then raise exception 'template not found'; end if;
 if p_active and not exists(select 1 from public.communication_templates where id=p_template_id and organization_id=p_organization_id and active) then raise exception 'active template required'; end if;
 if p_trigger='programado' and p_scheduled_at is null then raise exception 'scheduled datetime required'; end if;
 v_next:=case when p_trigger='programado' then p_scheduled_at else null end;
 if p_automation_id is null then insert into public.communication_automations(organization_id,name,trigger_type,recipient_status,template_id,consent_purpose,delay_minutes,send_time,scheduled_at,next_run_at,active,created_by,updated_by) values(p_organization_id,trim(p_name),p_trigger,p_recipient_status,p_template_id,p_consent_purpose,p_delay_minutes,p_send_time,p_scheduled_at,v_next,coalesce(p_active,false),auth.uid(),auth.uid()) returning id into v_id; v_action='automation_created';
 else update public.communication_automations set name=trim(p_name),trigger_type=p_trigger,recipient_status=p_recipient_status,template_id=p_template_id,consent_purpose=p_consent_purpose,delay_minutes=p_delay_minutes,send_time=p_send_time,scheduled_at=p_scheduled_at,next_run_at=v_next,active=coalesce(p_active,false),updated_by=auth.uid(),updated_at=now() where id=p_automation_id and organization_id=p_organization_id returning id into v_id; if v_id is null then raise exception 'automation not found'; end if; v_action='automation_updated'; end if;
 insert into public.communication_automation_audit_log(organization_id,automation_id,actor_user_id,action,details) values(p_organization_id,v_id,auth.uid(),v_action,jsonb_build_object('trigger',p_trigger,'active',coalesce(p_active,false)));
 return v_id;
end$$;
create or replace function koinon_private.duplicate_flow_automation(p_automation_id uuid,p_organization_id uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare a public.communication_automations%rowtype; v_id uuid;
begin perform koinon_private.assert_people_manager(p_organization_id); select * into a from public.communication_automations where id=p_automation_id and organization_id=p_organization_id; if not found then raise exception 'automation not found'; end if; insert into public.communication_automations(organization_id,name,trigger_type,recipient_status,template_id,consent_purpose,delay_minutes,send_time,scheduled_at,next_run_at,provider,active,created_by,updated_by) values(p_organization_id,left(a.name||' (cópia)',120),a.trigger_type,a.recipient_status,a.template_id,a.consent_purpose,a.delay_minutes,a.send_time,a.scheduled_at,a.next_run_at,a.provider,false,auth.uid(),auth.uid()) returning id into v_id; insert into public.communication_automation_audit_log(organization_id,automation_id,actor_user_id,action,details) values(p_organization_id,v_id,auth.uid(),'automation_duplicated',jsonb_build_object('source_automation_id',a.id)); return v_id; end$$;
create or replace function koinon_private.set_flow_automation_active(p_automation_id uuid,p_organization_id uuid,p_active boolean) returns void language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin perform koinon_private.assert_people_manager(p_organization_id); update public.communication_automations a set active=p_active,updated_by=auth.uid(),updated_at=now() where a.id=p_automation_id and a.organization_id=p_organization_id and (not p_active or exists(select 1 from public.communication_templates t where t.id=a.template_id and t.organization_id=a.organization_id and t.active)) returning id into v_id; if v_id is null then raise exception 'automation not found or template inactive'; end if; insert into public.communication_automation_audit_log(organization_id,automation_id,actor_user_id,action) values(p_organization_id,v_id,auth.uid(),case when p_active then 'automation_activated' else 'automation_paused' end); end$$;
create or replace function koinon_private.cancel_flow_message(p_message_id uuid,p_organization_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare v_automation uuid;
begin perform koinon_private.assert_people_manager(p_organization_id); update public.communication_outbox set status='cancelada',last_error='cancelled_by_manager',updated_at=now() where id=p_message_id and organization_id=p_organization_id and status in ('agendada','pendente') returning automation_id into v_automation; if v_automation is null then raise exception 'pending message not found'; end if; insert into public.communication_delivery_attempts(organization_id,outbox_id,attempt,outcome) values(p_organization_id,p_message_id,0,'cancelled'); insert into public.communication_automation_audit_log(organization_id,automation_id,actor_user_id,action,details) values(p_organization_id,v_automation,auth.uid(),'message_cancelled',jsonb_build_object('message_id',p_message_id)); end$$;

create or replace function public.save_flow_automation(p_automation_id uuid,p_organization_id uuid,p_name text,p_trigger text,p_recipient_status text,p_template_id uuid,p_consent_purpose text,p_delay_minutes integer,p_send_time time,p_scheduled_at timestamptz,p_active boolean) returns uuid language sql security invoker set search_path='' as $$select koinon_private.save_flow_automation(p_automation_id,p_organization_id,p_name,p_trigger,p_recipient_status,p_template_id,p_consent_purpose,p_delay_minutes,p_send_time,p_scheduled_at,p_active)$$;
create or replace function public.duplicate_flow_automation(p_automation_id uuid,p_organization_id uuid) returns uuid language sql security invoker set search_path='' as $$select koinon_private.duplicate_flow_automation(p_automation_id,p_organization_id)$$;
create or replace function public.set_flow_automation_active(p_automation_id uuid,p_organization_id uuid,p_active boolean) returns void language sql security invoker set search_path='' as $$select koinon_private.set_flow_automation_active(p_automation_id,p_organization_id,p_active)$$;
create or replace function public.cancel_flow_message(p_message_id uuid,p_organization_id uuid) returns void language sql security invoker set search_path='' as $$select koinon_private.cancel_flow_message(p_message_id,p_organization_id)$$;
create or replace function public.simulate_flow_messages(p_organization_id uuid,p_limit integer default 20) returns integer language sql security invoker set search_path='' as $$select koinon_private.flow_simulate(p_organization_id,p_limit)$$;
revoke all on function koinon_private.flow_render(uuid,uuid,uuid,timestamptz),koinon_private.flow_schedule_at(integer,time,text),koinon_private.flow_enqueue(uuid,uuid,text,timestamptz),koinon_private.flow_dispatch_person(uuid,uuid,text,text),koinon_private.flow_people_trigger(),koinon_private.flow_consent_trigger(),koinon_private.flow_prepare_due(integer,uuid),koinon_private.flow_simulate(uuid,integer),koinon_private.save_flow_automation(uuid,uuid,text,text,text,uuid,text,integer,time,timestamptz,boolean),koinon_private.duplicate_flow_automation(uuid,uuid),koinon_private.set_flow_automation_active(uuid,uuid,boolean),koinon_private.cancel_flow_message(uuid,uuid) from public,anon,authenticated;
grant execute on function koinon_private.save_flow_automation(uuid,uuid,text,text,text,uuid,text,integer,time,timestamptz,boolean),koinon_private.duplicate_flow_automation(uuid,uuid),koinon_private.set_flow_automation_active(uuid,uuid,boolean),koinon_private.cancel_flow_message(uuid,uuid),koinon_private.flow_simulate(uuid,integer) to authenticated;
revoke all on function public.save_flow_automation(uuid,uuid,text,text,text,uuid,text,integer,time,timestamptz,boolean),public.duplicate_flow_automation(uuid,uuid),public.set_flow_automation_active(uuid,uuid,boolean),public.cancel_flow_message(uuid,uuid),public.simulate_flow_messages(uuid,integer) from public,anon;
grant execute on function public.save_flow_automation(uuid,uuid,text,text,text,uuid,text,integer,time,timestamptz,boolean),public.duplicate_flow_automation(uuid,uuid),public.set_flow_automation_active(uuid,uuid,boolean),public.cancel_flow_message(uuid,uuid),public.simulate_flow_messages(uuid,integer) to authenticated;

-- Controlled activation only, after review. Exactly one scheduler job may call this central routine.
-- select cron.schedule('koinon-flow-processor','*/5 * * * *',$$select koinon_private.flow_prepare_due(100,null)$$);
-- pg_net is intentionally not invoked: a reviewed worker can later claim provider-backed messages.
