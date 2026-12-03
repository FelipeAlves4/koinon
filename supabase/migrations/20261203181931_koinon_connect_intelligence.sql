-- Connect stores only operational content; external providers remain disabled.
create table public.connect_conversations (id uuid primary key default gen_random_uuid(),organization_id uuid not null references public.organizations(id),user_id uuid not null references auth.users(id),provider text not null default 'simulator' check(provider in ('simulator','whatsapp_cloud')),status text not null default 'active' check(status in ('active','closed')),expires_at timestamptz,created_at timestamptz not null default now(),unique(organization_id,id),unique(organization_id,id,user_id));
create table public.connect_messages (id uuid primary key default gen_random_uuid(),organization_id uuid not null,conversation_id uuid not null,role text not null check(role in ('user','assistant','system')),content text not null check(char_length(content)<=2000),external_message_id text,created_at timestamptz not null default now(),unique(organization_id,external_message_id),foreign key(organization_id,conversation_id) references public.connect_conversations(organization_id,id));
create table public.connect_pending_actions (id uuid primary key default gen_random_uuid(),organization_id uuid not null references public.organizations(id),user_id uuid not null references auth.users(id),conversation_id uuid not null,action_name text not null check(action_name in ('create_person','record_visit','start_journey','move_journey','create_task','complete_task')),payload jsonb not null,nonce uuid not null default gen_random_uuid(),status text not null default 'pending' check(status in ('pending','cancelled','expired','executed','failed')),expires_at timestamptz not null default now()+interval '10 minutes',executed_at timestamptz,created_at timestamptz not null default now(),unique(organization_id,nonce),unique(organization_id,id),foreign key(organization_id,conversation_id,user_id) references public.connect_conversations(organization_id,id,user_id));
create table public.connect_execution_log (id uuid primary key default gen_random_uuid(),organization_id uuid not null references public.organizations(id),pending_action_id uuid not null,actor_user_id uuid not null references auth.users(id),action_name text not null,success boolean not null,details jsonb not null default '{}'::jsonb,created_at timestamptz not null default now(),unique(organization_id,pending_action_id),foreign key(organization_id,pending_action_id) references public.connect_pending_actions(organization_id,id));
create table public.connect_integrations (id uuid primary key default gen_random_uuid(),organization_id uuid not null references public.organizations(id),provider text not null check(provider in ('simulator','whatsapp_cloud')),enabled boolean not null default false,config jsonb not null default '{}'::jsonb,created_at timestamptz not null default now(),unique(organization_id,provider));
create table public.connect_automation_rules (id uuid primary key default gen_random_uuid(),organization_id uuid not null references public.organizations(id),event_type text not null check(event_type in ('person_created','visit_recorded','journey_started','journey_stage_changed','task_due','task_overdue')),action_type text not null default 'internal_task' check(action_type='internal_task'),enabled boolean not null default true,created_at timestamptz not null default now());
do $$ declare t text; begin foreach t in array array['connect_conversations','connect_messages','connect_pending_actions','connect_execution_log','connect_integrations','connect_automation_rules'] loop execute format('alter table public.%I enable row level security',t);execute format('revoke all on public.%I from public,anon,authenticated',t);execute format('grant select on public.%I to authenticated',t);end loop;end $$;
create index connect_messages_conversation_idx on public.connect_messages(organization_id,conversation_id,created_at);
create index connect_pending_action_idx on public.connect_pending_actions(organization_id,user_id,status,expires_at);

-- Conversation content and execution history belong to their initiating manager.
create policy connect_conversations_own_read on public.connect_conversations for select to authenticated using(user_id=(select auth.uid()) and koinon_private.has_active_membership(organization_id,'gestor'));
create policy connect_messages_own_read on public.connect_messages for select to authenticated using(exists(select 1 from public.connect_conversations c where c.id=conversation_id and c.organization_id=connect_messages.organization_id and c.user_id=(select auth.uid())));
create policy connect_pending_actions_own_read on public.connect_pending_actions for select to authenticated using(user_id=(select auth.uid()) and koinon_private.has_active_membership(organization_id,'gestor'));
create policy connect_execution_log_own_read on public.connect_execution_log for select to authenticated using(actor_user_id=(select auth.uid()) and koinon_private.has_active_membership(organization_id,'gestor') and exists(select 1 from public.connect_pending_actions a where a.id=pending_action_id and a.organization_id=connect_execution_log.organization_id and a.user_id=(select auth.uid())));
create policy connect_integrations_manager_read on public.connect_integrations for select to authenticated using(koinon_private.has_active_membership(organization_id,'gestor'));
create policy connect_automation_rules_manager_read on public.connect_automation_rules for select to authenticated using(koinon_private.has_active_membership(organization_id,'gestor'));
-- Integration config is server-only metadata; never expose credentials.
revoke select on public.connect_integrations from authenticated;
grant select(id,organization_id,provider,enabled,created_at) on public.connect_integrations to authenticated;
alter table public.connect_integrations add constraint connect_external_provider_disabled check(provider<>'whatsapp_cloud' or not enabled);
create unique index connect_single_pending_per_conversation on public.connect_pending_actions(conversation_id) where status='pending';
create index connect_conversation_owner_idx on public.connect_conversations(organization_id,user_id,created_at desc);

create function koinon_private.connect_open(p_organization_id uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
 perform koinon_private.assert_people_manager(p_organization_id);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_organization_id::text||':'||auth.uid()::text,0));
 if (select count(*) from public.connect_conversations where organization_id=p_organization_id and user_id=auth.uid() and created_at>now()-interval '1 hour')>=20 then raise exception 'conversation rate limit'; end if;
 insert into public.connect_conversations(organization_id,user_id,provider,expires_at) values(p_organization_id,auth.uid(),'simulator',now()+interval '24 hours') returning id into v_id;
 return v_id;
end$$;

-- All callers acquire the conversation row before modifying actions or messages.
create function koinon_private.connect_lock_conversation(p_organization_id uuid,p_conversation_id uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 perform koinon_private.assert_people_manager(p_organization_id);
 perform 1 from public.connect_conversations where id=p_conversation_id and organization_id=p_organization_id and user_id=auth.uid() and provider='simulator' and status='active' and expires_at>now() for update;
 if not found then raise exception 'active own conversation required'; end if;
end$$;

create function koinon_private.connect_prepare(p_organization_id uuid,p_conversation_id uuid,p_action_name text,p_payload jsonb,p_request_id uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_old record; v_allowed text[]; v_required text[]; v_key text; v_value jsonb;
begin
 perform koinon_private.connect_lock_conversation(p_organization_id,p_conversation_id);
 if p_request_id is null or p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>4000 then raise exception 'invalid connect payload'; end if;
 case p_action_name
  when 'create_person' then v_required:=array['name','status','congregation_id']; v_allowed:=v_required;
  when 'record_visit' then v_required:=array['person_id','congregation_id','visited_at']; v_allowed:=v_required;
  when 'start_journey' then v_required:=array['person_id']; v_allowed:=v_required;
  when 'move_journey' then v_required:=array['journey_id','stage']; v_allowed:=v_required;
  when 'create_task' then v_required:=array['person_id','title']; v_allowed:=v_required||array['journey_id','priority','due_date'];
  when 'complete_task' then v_required:=array['task_id']; v_allowed:=v_required;
  else raise exception 'unsupported connect action';
 end case;
 if not (p_payload ?& v_required) or p_payload-v_allowed<>'{}'::jsonb then raise exception 'invalid connect fields'; end if;
 for v_key,v_value in select key,value from jsonb_each(p_payload) loop
  if jsonb_typeof(v_value)<>'string' or char_length(trim(v_value#>>'{}'))=0 then raise exception 'invalid connect field type'; end if;
 end loop;
 select id,user_id,conversation_id,action_name,payload into v_old from public.connect_pending_actions where organization_id=p_organization_id and nonce=p_request_id;
 if found then
  if v_old.user_id<>auth.uid() or v_old.conversation_id<>p_conversation_id or v_old.action_name<>p_action_name or v_old.payload<>p_payload then raise exception 'request conflict';end if;
  return v_old.id;
 end if;
 if p_action_name='create_person' then
  if p_payload->>'status' not in ('membro','visitante') then raise exception 'invalid person status'; end if;
  perform koinon_private.validate_person(p_payload->>'name',p_payload->>'status',null,null,(p_payload->>'congregation_id')::uuid,p_organization_id);
 elsif p_action_name in ('record_visit','start_journey','create_task') then
  perform koinon_private.assert_care_person(p_organization_id,(p_payload->>'person_id')::uuid);
  if p_action_name='record_visit' then
   if (p_payload->>'visited_at')::date>current_date then raise exception 'valid visit date required';end if;
   if not exists(select 1 from public.congregations where id=(p_payload->>'congregation_id')::uuid and organization_id=p_organization_id and active) then raise exception 'active congregation required';end if;
  elsif p_action_name='create_task' then
   if char_length(trim(p_payload->>'title')) not between 1 and 180 or coalesce(p_payload->>'priority','media') not in ('baixa','media','alta') then raise exception 'invalid task fields';end if;
   if p_payload ? 'due_date' then perform (p_payload->>'due_date')::date;end if;
   if p_payload ? 'journey_id' and not exists(select 1 from public.journeys where id=(p_payload->>'journey_id')::uuid and organization_id=p_organization_id and person_id=(p_payload->>'person_id')::uuid) then raise exception 'journey does not match person';end if;
  end if;
 elsif p_action_name='move_journey' then
  if p_payload->>'stage' not in ('primeira-visita','contato-pendente','contato-realizado','integracao','discipulado','integrado') then raise exception 'invalid care stage';end if;
  if not exists(select 1 from public.journeys j join public.people p on p.organization_id=j.organization_id and p.id=j.person_id where j.id=(p_payload->>'journey_id')::uuid and j.organization_id=p_organization_id and p.status<>'arquivado') then raise exception 'active journey required';end if;
 elsif p_action_name='complete_task' then
  if not exists(select 1 from public.care_tasks t join public.people p on p.organization_id=t.organization_id and p.id=t.person_id where t.id=(p_payload->>'task_id')::uuid and t.organization_id=p_organization_id and t.status='pendente' and p.status<>'arquivado') then raise exception 'pending task required';end if;
 end if;
 update public.connect_pending_actions set status='expired' where conversation_id=p_conversation_id and status='pending' and expires_at<=now();
 if exists(select 1 from public.connect_pending_actions where conversation_id=p_conversation_id and status='pending') then raise exception 'resolve previous pending action';end if;
 if (select count(*) from public.connect_pending_actions where conversation_id=p_conversation_id and created_at>now()-interval '1 minute')>=12 then raise exception 'action rate limit';end if;
 insert into public.connect_pending_actions(organization_id,user_id,conversation_id,action_name,payload,nonce) values(p_organization_id,auth.uid(),p_conversation_id,p_action_name,p_payload,p_request_id) returning id into v_id;
 return v_id;
end$$;

-- Resolve only the immutable, previously prepared payload. Effects and audit are atomic.
-- A replay returns the stored terminal status; it never runs the action again.
create function koinon_private.connect_resolve(p_organization_id uuid,p_conversation_id uuid,p_action_id uuid,p_confirm boolean) returns text language plpgsql security definer set search_path='' as $$
declare a public.connect_pending_actions%rowtype; v_result uuid;
begin
 perform koinon_private.connect_lock_conversation(p_organization_id,p_conversation_id);
 if p_action_id is null or p_confirm is null then raise exception 'invalid confirmation';end if;
 select * into a from public.connect_pending_actions where id=p_action_id and organization_id=p_organization_id and conversation_id=p_conversation_id and user_id=auth.uid() for update;
 if not found then raise exception 'own pending action required';end if;
 if a.status<>'pending' then return a.status;end if;
 if a.expires_at<=now() then update public.connect_pending_actions set status='expired' where id=a.id;return 'expired';end if;
 if not p_confirm then update public.connect_pending_actions set status='cancelled' where id=a.id;return 'cancelled';end if;
 begin
  case a.action_name
   when 'create_person' then v_result:=koinon_private.save_person(null,p_organization_id,a.payload->>'name',a.payload->>'status',(a.payload->>'congregation_id')::uuid,null,null,null);
   when 'record_visit' then v_result:=koinon_private.record_care_visit((a.payload->>'person_id')::uuid,p_organization_id,(a.payload->>'congregation_id')::uuid,(a.payload->>'visited_at')::date,null);
   when 'start_journey' then v_result:=koinon_private.start_care_journey((a.payload->>'person_id')::uuid,p_organization_id,null);
   when 'move_journey' then perform koinon_private.move_care_journey((a.payload->>'journey_id')::uuid,p_organization_id,a.payload->>'stage',null,null);
   when 'create_task' then v_result:=koinon_private.save_care_task(null,p_organization_id,(a.payload->>'person_id')::uuid,(a.payload->>'journey_id')::uuid,a.payload->>'title',coalesce(a.payload->>'priority','media'),(a.payload->>'due_date')::date,null);
   when 'complete_task' then perform koinon_private.set_care_task_status((a.payload->>'task_id')::uuid,p_organization_id,'concluida',null);
   else raise exception 'unsupported connect action';
  end case;
  update public.connect_pending_actions set status='executed',executed_at=now() where id=a.id;
  insert into public.connect_execution_log(organization_id,pending_action_id,actor_user_id,action_name,success,details) values(p_organization_id,a.id,auth.uid(),a.action_name,true,jsonb_strip_nulls(jsonb_build_object('result_id',v_result)));
  return 'executed';
 exception when others then
  -- Roll back the action subtransaction; retain only a sanitized failure audit.
  update public.connect_pending_actions set status='failed' where id=a.id;
  insert into public.connect_execution_log(organization_id,pending_action_id,actor_user_id,action_name,success,details) values(p_organization_id,a.id,auth.uid(),a.action_name,false,jsonb_build_object('code',SQLSTATE));
  return 'failed';
 end;
end$$;
revoke all on function koinon_private.connect_open(uuid),koinon_private.connect_lock_conversation(uuid,uuid),koinon_private.connect_prepare(uuid,uuid,text,jsonb,uuid),koinon_private.connect_resolve(uuid,uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function koinon_private.connect_open(uuid),koinon_private.connect_prepare(uuid,uuid,text,jsonb,uuid),koinon_private.connect_resolve(uuid,uuid,uuid,boolean) to authenticated;
create function public.connect_open(p_organization_id uuid) returns uuid language sql security invoker set search_path='' as $$select koinon_private.connect_open(p_organization_id)$$;
create function public.connect_prepare(p_organization_id uuid,p_conversation_id uuid,p_action_name text,p_payload jsonb,p_request_id uuid) returns uuid language sql security invoker set search_path='' as $$select koinon_private.connect_prepare(p_organization_id,p_conversation_id,p_action_name,p_payload,p_request_id)$$;
create function public.connect_resolve(p_organization_id uuid,p_conversation_id uuid,p_action_id uuid,p_confirm boolean) returns text language sql security invoker set search_path='' as $$select koinon_private.connect_resolve(p_organization_id,p_conversation_id,p_action_id,p_confirm)$$;
revoke all on function public.connect_open(uuid),public.connect_prepare(uuid,uuid,text,jsonb,uuid),public.connect_resolve(uuid,uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.connect_open(uuid),public.connect_prepare(uuid,uuid,text,jsonb,uuid),public.connect_resolve(uuid,uuid,uuid,boolean) to authenticated;
