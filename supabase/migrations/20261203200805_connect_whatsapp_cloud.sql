-- Review before applying. Dedicated ingress uses an opaque server-side token hash, never service_role.
create extension if not exists pgcrypto;
create table public.connect_whatsapp_events(id uuid primary key default gen_random_uuid(),organization_id uuid references public.organizations(id),external_message_id text not null unique,phone_number_id text not null,sender_hash text,kind text not null check(kind in ('text','audio','delivery')),body text check(body is null or char_length(body)<=2000),audio_media_id text,status text not null default 'received' check(status in ('received','linked','queued','processed','failed','delivered','read')),error_code text,received_at timestamptz not null default now(),processed_at timestamptz);
alter table public.connect_whatsapp_events enable row level security;
revoke all on public.connect_whatsapp_events from public,anon,authenticated;
create index connect_whatsapp_events_org_idx on public.connect_whatsapp_events(organization_id,received_at desc);
create index connect_whatsapp_events_phone_idx on public.connect_whatsapp_events(phone_number_id,received_at desc);

create or replace function koinon_private.connect_request_whatsapp_link(p_organization_id uuid,p_phone_hash text,p_verification_hash text) returns timestamptz language plpgsql security definer set search_path='' as $$
declare v_other uuid;v_expiry timestamptz:=now()+interval '10 minutes';
begin
 perform koinon_private.assert_people_manager(p_organization_id);
 if char_length(trim(coalesce(p_phone_hash,'')))<>64 or char_length(trim(coalesce(p_verification_hash,'')))<>64 then raise exception 'invalid link request';end if;
 select user_id into v_other from public.connect_manager_links where provider='whatsapp_cloud' and phone_hash=p_phone_hash and revoked_at is null and user_id<>auth.uid() limit 1 for update;
 if found then raise exception 'phone already linked';end if;
 insert into public.connect_manager_links(organization_id,user_id,provider,phone_hash,verification_hash,attempts,expires_at,used_at,revoked_at) values(p_organization_id,auth.uid(),'whatsapp_cloud',p_phone_hash,p_verification_hash,0,v_expiry,null,null) on conflict(organization_id,user_id,provider) do update set phone_hash=excluded.phone_hash,verification_hash=excluded.verification_hash,attempts=0,expires_at=excluded.expires_at,used_at=null,revoked_at=null;
 return v_expiry;
end$$;
create or replace function koinon_private.connect_revoke_whatsapp_link(p_organization_id uuid) returns void language plpgsql security definer set search_path='' as $$
begin perform koinon_private.assert_people_manager(p_organization_id);update public.connect_manager_links set revoked_at=now() where organization_id=p_organization_id and user_id=auth.uid() and provider='whatsapp_cloud' and revoked_at is null;end$$;
create or replace function public.connect_request_whatsapp_link(p_organization_id uuid,p_phone_hash text,p_verification_hash text) returns timestamptz language sql security invoker set search_path='' as $$select koinon_private.connect_request_whatsapp_link(p_organization_id,p_phone_hash,p_verification_hash)$$;
create or replace function public.connect_revoke_whatsapp_link(p_organization_id uuid) returns void language sql security invoker set search_path='' as $$select koinon_private.connect_revoke_whatsapp_link(p_organization_id)$$;

-- The secret hash lives only in connect_integrations.config. Its plaintext stays server-side.
create or replace function koinon_private.connect_whatsapp_ingest(p_phone_number_id text,p_external_message_id text,p_sender_hash text,p_kind text,p_text text,p_audio_id text,p_ingress_token_hash text) returns boolean language plpgsql security definer set search_path='' as $$
declare v_integration public.connect_integrations%rowtype;v_link public.connect_manager_links%rowtype;
begin
 if char_length(trim(coalesce(p_phone_number_id,''))) not between 1 and 80 or char_length(trim(coalesce(p_external_message_id,''))) not between 1 and 180 or p_kind not in ('text','audio') or char_length(trim(coalesce(p_sender_hash,'')))<>64 or char_length(trim(coalesce(p_ingress_token_hash,'')))<>64 then raise exception 'invalid webhook event';end if;
 select * into v_integration from public.connect_integrations where provider='whatsapp_cloud' and enabled and config->>'phone_number_id'=p_phone_number_id and config->>'ingress_token_hash'=p_ingress_token_hash for update;
 if not found then raise exception 'unknown or disabled whatsapp receiver';end if;
 insert into public.connect_whatsapp_events(organization_id,external_message_id,phone_number_id,sender_hash,kind,body,audio_media_id) values(v_integration.organization_id,p_external_message_id,p_phone_number_id,p_sender_hash,p_kind,case when p_kind='text' then nullif(trim(p_text),'') else null end,case when p_kind='audio' then nullif(trim(p_audio_id),'') else null end) on conflict(external_message_id) do nothing;
 if not found then return true;end if;
 select * into v_link from public.connect_manager_links where organization_id=v_integration.organization_id and provider='whatsapp_cloud' and phone_hash=p_sender_hash and revoked_at is null order by created_at desc limit 1 for update;
 if not found then update public.connect_whatsapp_events set status='received',error_code='unknown_sender' where external_message_id=p_external_message_id;return true;end if;
 if v_link.used_at is null then
  if p_kind='text' and v_link.expires_at>now() and v_link.attempts<5 and p_text is not null and encode(digest(trim(p_text),'sha256'),'hex')=v_link.verification_hash then update public.connect_manager_links set used_at=now(),attempts=attempts+1 where id=v_link.id;update public.connect_whatsapp_events set status='linked',processed_at=now() where external_message_id=p_external_message_id;else update public.connect_manager_links set attempts=attempts+1,revoked_at=case when attempts+1>=5 or expires_at<=now() then now() else null end where id=v_link.id;update public.connect_whatsapp_events set status='failed',error_code='link_verification_failed' where external_message_id=p_external_message_id;end if;return true;
 end if;
 if not exists(select 1 from public.organization_memberships m join public.organizations o on o.id=m.organization_id where m.organization_id=v_integration.organization_id and m.user_id=v_link.user_id and m.active and m.role='gestor' and o.status='active') then update public.connect_whatsapp_events set status='failed',error_code='link_permission_revoked' where external_message_id=p_external_message_id;return true;end if;
 update public.connect_whatsapp_events set status='queued' where external_message_id=p_external_message_id;return true;
end$$;
create or replace function koinon_private.connect_whatsapp_delivery_status(p_external_message_id text,p_status text,p_ingress_token_hash text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if char_length(trim(coalesce(p_external_message_id,''))) not between 1 and 180 or p_status not in ('sent','delivered','read','failed') or char_length(trim(coalesce(p_ingress_token_hash,'')))<>64 then raise exception 'invalid delivery event';end if;
 update public.connect_whatsapp_events e set status=case when p_status in ('delivered','read') then p_status else 'failed' end,processed_at=now() where external_message_id=p_external_message_id and exists(select 1 from public.connect_integrations i where i.organization_id=e.organization_id and i.provider='whatsapp_cloud' and i.enabled and i.config->>'ingress_token_hash'=p_ingress_token_hash);
 return found;
end$$;
create or replace function public.connect_whatsapp_ingest(p_phone_number_id text,p_external_message_id text,p_sender_hash text,p_kind text,p_text text,p_audio_id text,p_ingress_token_hash text) returns boolean language sql security invoker set search_path='' as $$select koinon_private.connect_whatsapp_ingest(p_phone_number_id,p_external_message_id,p_sender_hash,p_kind,p_text,p_audio_id,p_ingress_token_hash)$$;
create or replace function public.connect_whatsapp_delivery_status(p_external_message_id text,p_status text,p_ingress_token_hash text) returns boolean language sql security invoker set search_path='' as $$select koinon_private.connect_whatsapp_delivery_status(p_external_message_id,p_status,p_ingress_token_hash)$$;
revoke all on function koinon_private.connect_whatsapp_ingest(text,text,text,text,text,text,text),koinon_private.connect_whatsapp_delivery_status(text,text,text),public.connect_whatsapp_ingest(text,text,text,text,text,text,text),public.connect_whatsapp_delivery_status(text,text,text) from public,authenticated;
grant execute on function public.connect_whatsapp_ingest(text,text,text,text,text,text,text),public.connect_whatsapp_delivery_status(text,text,text),koinon_private.connect_whatsapp_ingest(text,text,text,text,text,text,text),koinon_private.connect_whatsapp_delivery_status(text,text,text) to anon;
revoke all on function koinon_private.connect_request_whatsapp_link(uuid,text,text),koinon_private.connect_revoke_whatsapp_link(uuid),public.connect_request_whatsapp_link(uuid,text,text),public.connect_revoke_whatsapp_link(uuid) from public,anon,authenticated;
grant execute on function koinon_private.connect_request_whatsapp_link(uuid,text,text),koinon_private.connect_revoke_whatsapp_link(uuid),public.connect_request_whatsapp_link(uuid,text,text),public.connect_revoke_whatsapp_link(uuid) to authenticated;

-- WhatsApp Cloud is now an explicitly reviewed provider. The previous guard made
-- a correctly configured integration impossible to enable.
alter table public.connect_integrations drop constraint if exists connect_external_provider_disabled;

-- A message is first persisted, then processed from this durable work queue.
-- No user JWT is minted for a linked manager: the worker verifies the stored
-- link and current membership again before it performs a named operation.
alter table public.connect_whatsapp_events add column if not exists manager_link_id uuid references public.connect_manager_links(id);
alter table public.connect_whatsapp_events add column if not exists conversation_id uuid;
alter table public.connect_whatsapp_events add column if not exists attempts integer not null default 0 check(attempts >= 0 and attempts <= 20);
alter table public.connect_whatsapp_events add column if not exists available_at timestamptz not null default now();
alter table public.connect_whatsapp_events add column if not exists locked_at timestamptz;
create index if not exists connect_whatsapp_events_queue_idx on public.connect_whatsapp_events(status,available_at) where status='queued';

create table public.connect_whatsapp_outbox(
 id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
 in_reply_to_event_id uuid not null unique references public.connect_whatsapp_events(id), recipient_hash text not null check(char_length(recipient_hash)=64),
 body text not null check(char_length(body) between 1 and 2000), status text not null default 'queued' check(status in ('queued','sending','sent','delivered','read','failed','suppressed')),
 provider_message_id text unique, attempts integer not null default 0 check(attempts >= 0 and attempts <= 20), available_at timestamptz not null default now(), locked_at timestamptz, last_error text, created_at timestamptz not null default now(), sent_at timestamptz
);
create table public.connect_whatsapp_delivery_attempts(
 id uuid primary key default gen_random_uuid(), outbox_id uuid not null references public.connect_whatsapp_outbox(id) on delete cascade,
 attempt_number integer not null check(attempt_number > 0), outcome text not null check(outcome in ('claimed','sent','failed','delivery_status')), details jsonb not null default '{}'::jsonb, created_at timestamptz not null default now(), unique(outbox_id,attempt_number,outcome)
);
create table public.connect_agent_usage(
 id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id), channel text not null check(channel in ('web','whatsapp_cloud')), metric text not null check(metric in ('message_received','message_sent','input_tokens','output_tokens','ai_request','audio_seconds','tool_execution')), quantity integer not null default 1 check(quantity >= 0), created_at timestamptz not null default now()
);
alter table public.connect_whatsapp_outbox enable row level security;
alter table public.connect_whatsapp_delivery_attempts enable row level security;
alter table public.connect_agent_usage enable row level security;
revoke all on public.connect_whatsapp_outbox,public.connect_whatsapp_delivery_attempts,public.connect_agent_usage from public,anon,authenticated;
create index connect_whatsapp_outbox_queue_idx on public.connect_whatsapp_outbox(status,available_at) where status='queued';
create index connect_agent_usage_org_idx on public.connect_agent_usage(organization_id,created_at desc);

-- Centralizes the existing person rule for interactive and durable channels.
-- The explicit actor is audited and re-authorized; it is not a fabricated JWT.
create or replace function koinon_private.save_person_as(p_actor_user_id uuid,p_person_id uuid,p_organization_id uuid,p_name text,p_status text,p_congregation_id uuid,p_phone text default null,p_email text default null,p_family_group_id uuid default null) returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_action text; v_previous_status text;
begin
 if p_actor_user_id is null or not exists(select 1 from public.organization_memberships m join public.organizations o on o.id=m.organization_id where m.organization_id=p_organization_id and m.user_id=p_actor_user_id and m.active and m.role='gestor' and o.status='active') then raise exception 'active organization manager required'; end if;
 perform koinon_private.validate_person(p_name,p_status,p_phone,p_email,p_congregation_id,p_organization_id);
 if p_family_group_id is not null and not exists(select 1 from public.family_groups f where f.id=p_family_group_id and f.organization_id=p_organization_id) then raise exception 'family group not found'; end if;
 if p_person_id is null then
  insert into public.people(organization_id,congregation_id,name,status,phone,email,family_group_id,archived_at,archived_by,status_before_archive) values(p_organization_id,p_congregation_id,trim(p_name),p_status,nullif(trim(p_phone),''),nullif(lower(trim(p_email)),''),p_family_group_id,case when p_status='arquivado' then now() end,case when p_status='arquivado' then p_actor_user_id end,case when p_status='arquivado' then 'visitante' end) returning id into v_id; v_action='person_created';
 else
  select status into v_previous_status from public.people where id=p_person_id and organization_id=p_organization_id for update;
  if not found then raise exception 'person not found'; end if;
  update public.people set name=trim(p_name),status=p_status,congregation_id=p_congregation_id,phone=nullif(trim(p_phone),''),email=nullif(lower(trim(p_email)),''),family_group_id=p_family_group_id,updated_at=now(),status_before_archive=case when p_status='arquivado' then case when status='arquivado' then coalesce(status_before_archive,'visitante') else status end else null end,archived_at=case when p_status='arquivado' then coalesce(archived_at,now()) else null end,archived_by=case when p_status='arquivado' then coalesce(archived_by,p_actor_user_id) else null end where id=p_person_id and organization_id=p_organization_id returning id into v_id;
  if v_id is null then raise exception 'person not found'; end if; v_action=case when p_status='arquivado' and v_previous_status<>'arquivado' then 'person_archived' when p_status<>'arquivado' and v_previous_status='arquivado' then 'person_reactivated' else 'person_updated' end;
 end if;
 insert into public.people_audit_log(organization_id,person_id,actor_user_id,action,details) values(p_organization_id,v_id,p_actor_user_id,v_action,jsonb_build_object('status',p_status,'channel','whatsapp_cloud'));
 return v_id;
end$$;
create or replace function koinon_private.save_person(p_person_id uuid,p_organization_id uuid,p_name text,p_status text,p_congregation_id uuid,p_phone text default null,p_email text default null,p_family_group_id uuid default null) returns uuid language plpgsql security definer set search_path='' as $$begin perform koinon_private.assert_people_manager(p_organization_id); return koinon_private.save_person_as(auth.uid(),p_person_id,p_organization_id,p_name,p_status,p_congregation_id,p_phone,p_email,p_family_group_id); end$$;

create or replace function koinon_private.connect_whatsapp_ingest(p_phone_number_id text,p_external_message_id text,p_sender_hash text,p_kind text,p_text text,p_audio_id text,p_ingress_token_hash text) returns boolean language plpgsql security definer set search_path='' as $$
declare v_integration public.connect_integrations%rowtype; v_link public.connect_manager_links%rowtype; v_event_id uuid;
begin
 if char_length(trim(coalesce(p_phone_number_id,''))) not between 1 and 80 or char_length(trim(coalesce(p_external_message_id,''))) not between 1 and 180 or p_kind not in ('text','audio') or char_length(trim(coalesce(p_sender_hash,'')))<>64 or char_length(trim(coalesce(p_ingress_token_hash,'')))<>64 then raise exception 'invalid webhook event'; end if;
 select * into v_integration from public.connect_integrations where provider='whatsapp_cloud' and enabled and config->>'phone_number_id'=p_phone_number_id and config->>'ingress_token_hash'=p_ingress_token_hash for update;
 if not found then raise exception 'unknown or disabled whatsapp receiver'; end if;
 insert into public.connect_whatsapp_events(organization_id,external_message_id,phone_number_id,sender_hash,kind,body,audio_media_id) values(v_integration.organization_id,p_external_message_id,p_phone_number_id,p_sender_hash,p_kind,case when p_kind='text' then nullif(trim(p_text),'') end,case when p_kind='audio' then nullif(trim(p_audio_id),'') end) on conflict(external_message_id) do nothing returning id into v_event_id;
 if v_event_id is null then return true; end if;
 select * into v_link from public.connect_manager_links where organization_id=v_integration.organization_id and provider='whatsapp_cloud' and phone_hash=p_sender_hash and revoked_at is null order by created_at desc limit 1 for update;
 if not found then update public.connect_whatsapp_events set status='failed',error_code='unknown_sender',processed_at=now() where id=v_event_id; return true; end if;
 if v_link.used_at is null then
  if p_kind='text' and v_link.expires_at>now() and v_link.attempts<5 and p_text is not null and encode(digest(trim(p_text),'sha256'),'hex')=v_link.verification_hash then update public.connect_manager_links set used_at=now(),attempts=attempts+1 where id=v_link.id; update public.connect_whatsapp_events set status='linked',manager_link_id=v_link.id,processed_at=now() where id=v_event_id; else update public.connect_manager_links set attempts=attempts+1,revoked_at=case when attempts+1>=5 or expires_at<=now() then now() else null end where id=v_link.id; update public.connect_whatsapp_events set status='failed',error_code='link_verification_failed',processed_at=now() where id=v_event_id; end if;
  return true;
 end if;
 update public.connect_whatsapp_events set status='queued',manager_link_id=v_link.id,available_at=now() where id=v_event_id; return true;
end$$;

create or replace function koinon_private.connect_whatsapp_process(p_event_id uuid,p_ingress_token_hash text) returns boolean language plpgsql security definer set search_path='' as $$
declare e public.connect_whatsapp_events%rowtype; l public.connect_manager_links%rowtype; v_conversation uuid; v_context jsonb; v_text text; v_action uuid; v_congregation uuid; v_congregation_name text; v_count integer; v_pending public.connect_pending_actions%rowtype; v_result uuid;
begin
 select * into e from public.connect_whatsapp_events where id=p_event_id and status='queued' and available_at<=now() for update skip locked;
 if not found then return false; end if;
 if char_length(trim(coalesce(p_ingress_token_hash,'')))<>64 or not exists(select 1 from public.connect_integrations i where i.organization_id=e.organization_id and i.provider='whatsapp_cloud' and i.enabled and i.config->>'ingress_token_hash'=p_ingress_token_hash) then raise exception 'invalid worker credential'; end if;
 update public.connect_whatsapp_events set locked_at=now(),attempts=attempts+1 where id=e.id;
 select * into l from public.connect_manager_links where id=e.manager_link_id and organization_id=e.organization_id and used_at is not null and revoked_at is null for update;
 if not found or not exists(select 1 from public.organization_memberships m join public.organizations o on o.id=m.organization_id where m.organization_id=e.organization_id and m.user_id=l.user_id and m.active and m.role='gestor' and o.status='active') then update public.connect_whatsapp_events set status='failed',error_code='link_permission_revoked',processed_at=now(),locked_at=null where id=e.id; return true; end if;
 select id,context into v_conversation,v_context from public.connect_conversations where organization_id=e.organization_id and user_id=l.user_id and provider='whatsapp_cloud' and channel='whatsapp_cloud' and status='active' and expires_at>now() order by last_message_at desc limit 1 for update;
 if v_conversation is null then insert into public.connect_conversations(organization_id,user_id,provider,channel,expires_at,context) values(e.organization_id,l.user_id,'whatsapp_cloud','whatsapp_cloud',now()+interval '24 hours','{}') returning id,context into v_conversation,v_context; end if;
 if exists(select 1 from public.connect_messages where organization_id=e.organization_id and external_message_id=e.external_message_id) then update public.connect_whatsapp_events set status='processed',processed_at=now(),conversation_id=v_conversation,locked_at=null where id=e.id; return true; end if;
 if e.kind='audio' then v_text:='Recebi seu áudio, mas a transcrição ainda não está habilitada.'; else
  insert into public.connect_messages(organization_id,conversation_id,role,content,external_message_id,metadata) values(e.organization_id,v_conversation,'user',e.body,e.external_message_id,jsonb_build_object('channel','whatsapp_cloud'));
  select * into v_pending from public.connect_pending_actions where organization_id=e.organization_id and conversation_id=v_conversation and user_id=l.user_id and status='pending' and expires_at>now() order by created_at desc limit 1 for update;
  if found and lower(trim(e.body)) ~ '^(sim|confirmo|confirmar)[.!?]*$' then v_result:=koinon_private.save_person_as(l.user_id,null,e.organization_id,v_pending.payload->>'name',v_pending.payload->>'status',(v_pending.payload->>'congregation_id')::uuid); update public.connect_pending_actions set status='executed',executed_at=now() where id=v_pending.id; insert into public.connect_execution_log(organization_id,pending_action_id,actor_user_id,action_name,success,details) values(e.organization_id,v_pending.id,l.user_id,'create_person',true,jsonb_build_object('result_id',v_result)); v_context:='{}'; v_text:=format('%s foi cadastrada com sucesso.',v_pending.payload->>'name');
  elsif found and lower(trim(e.body)) ~ '^(cancelar|cancelo|nao|não)[.!?]*$' then update public.connect_pending_actions set status='cancelled' where id=v_pending.id; v_context:='{}'; v_text:='Cadastro cancelado.';
  elsif found then v_text:='Há uma confirmação pendente. Confirme ou cancele a ação atual.';
  elsif v_context ? 'name' and v_context ? 'status' then select id,name into v_congregation,v_congregation_name from public.congregations where organization_id=e.organization_id and active and lower(name)=lower(regexp_replace(regexp_replace(trim(e.body),'^(na|no|da|do)[[:space:]]+','','i'),'[.!?]+$','','g')) limit 1; if v_congregation is null then v_text:='Congregação não encontrada ou ambígua. Informe o nome exato.'; else insert into public.connect_pending_actions(organization_id,user_id,conversation_id,action_name,payload,nonce) values(e.organization_id,l.user_id,v_conversation,'create_person',jsonb_build_object('name',v_context->>'name','status',v_context->>'status','congregation_id',v_congregation::text),gen_random_uuid()) returning id into v_action; v_context:=v_context||jsonb_build_object('pending_action_id',v_action,'congregation_name',v_congregation_name); v_text:=format('Confirma o cadastro de %s como %s da congregação %s?',v_context->>'name',v_context->>'status',v_congregation_name); end if;
  elsif regexp_match(trim(e.body),'^cadastre[[:space:]]+(.+)[[:space:]]+como[[:space:]]+(visitante|membro)[.!?]*$','i') is not null then v_context:=jsonb_build_object('name',(regexp_match(trim(e.body),'^cadastre[[:space:]]+(.+)[[:space:]]+como[[:space:]]+(visitante|membro)[.!?]*$','i'))[1],'status',lower((regexp_match(trim(e.body),'^cadastre[[:space:]]+(.+)[[:space:]]+como[[:space:]]+(visitante|membro)[.!?]*$','i'))[2])); v_text:='Em qual congregação?';
  else v_text:='Use “Cadastre Maria Silva como visitante”.'; end if;
 end if;
 insert into public.connect_messages(organization_id,conversation_id,role,content,metadata) values(e.organization_id,v_conversation,'assistant',v_text,jsonb_build_object('in_reply_to',e.external_message_id,'channel','whatsapp_cloud'));
 update public.connect_conversations set context=coalesce(v_context,'{}'::jsonb),last_message_at=now() where id=v_conversation;
 insert into public.connect_whatsapp_outbox(organization_id,in_reply_to_event_id,recipient_hash,body) values(e.organization_id,e.id,e.sender_hash,v_text);
 insert into public.connect_agent_usage(organization_id,channel,metric,quantity) values(e.organization_id,'whatsapp_cloud','message_received',1),(e.organization_id,'whatsapp_cloud','message_sent',1);
 update public.connect_whatsapp_events set status='processed',processed_at=now(),conversation_id=v_conversation,locked_at=null where id=e.id; return true;
exception when others then update public.connect_whatsapp_events set status=case when attempts>=19 then 'failed' else 'queued' end,error_code=SQLSTATE,available_at=now()+interval '1 minute',locked_at=null where id=p_event_id; return false;
end$$;

create or replace function koinon_private.connect_whatsapp_delivery_status(p_external_message_id text,p_status text,p_ingress_token_hash text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if char_length(trim(coalesce(p_external_message_id,''))) not between 1 and 180 or p_status not in ('sent','delivered','read','failed') or char_length(trim(coalesce(p_ingress_token_hash,'')))<>64 then raise exception 'invalid delivery event'; end if;
 update public.connect_whatsapp_outbox o set status=case when p_status in ('sent','delivered','read') then p_status else 'failed' end,sent_at=case when p_status='sent' then now() else sent_at end,last_error=case when p_status='failed' then 'provider_failed' else null end where o.provider_message_id=p_external_message_id and exists(select 1 from public.connect_integrations i where i.organization_id=o.organization_id and i.provider='whatsapp_cloud' and i.enabled and i.config->>'ingress_token_hash'=p_ingress_token_hash);
 return found;
end$$;

-- The public wrappers are narrowly capability-guarded by the server-only
-- ingress hash. Private implementations are never executable by browser roles.
create or replace function public.connect_whatsapp_ingest(p_phone_number_id text,p_external_message_id text,p_sender_hash text,p_kind text,p_text text,p_audio_id text,p_ingress_token_hash text) returns boolean language sql security definer set search_path='' as $$select koinon_private.connect_whatsapp_ingest(p_phone_number_id,p_external_message_id,p_sender_hash,p_kind,p_text,p_audio_id,p_ingress_token_hash)$$;
create or replace function public.connect_whatsapp_process(p_event_id uuid,p_ingress_token_hash text) returns boolean language sql security definer set search_path='' as $$select koinon_private.connect_whatsapp_process(p_event_id,p_ingress_token_hash)$$;
create or replace function public.connect_whatsapp_process_external(p_external_message_id text,p_ingress_token_hash text) returns boolean language plpgsql security definer set search_path='' as $$
declare v_event_id uuid;
begin
 select id into v_event_id from public.connect_whatsapp_events where external_message_id=p_external_message_id;
 if v_event_id is null then return false; end if;
 return koinon_private.connect_whatsapp_process(v_event_id,p_ingress_token_hash);
end$$;
create or replace function public.connect_whatsapp_delivery_status(p_external_message_id text,p_status text,p_ingress_token_hash text) returns boolean language sql security definer set search_path='' as $$select koinon_private.connect_whatsapp_delivery_status(p_external_message_id,p_status,p_ingress_token_hash)$$;
revoke all on function koinon_private.save_person_as(uuid,uuid,uuid,text,text,uuid,text,text,uuid),koinon_private.connect_whatsapp_ingest(text,text,text,text,text,text,text),koinon_private.connect_whatsapp_process(uuid,text),koinon_private.connect_whatsapp_delivery_status(text,text,text) from public,anon,authenticated;
revoke all on function public.connect_whatsapp_ingest(text,text,text,text,text,text,text),public.connect_whatsapp_process(uuid,text),public.connect_whatsapp_process_external(text,text),public.connect_whatsapp_delivery_status(text,text,text) from public,authenticated;
grant execute on function public.connect_whatsapp_ingest(text,text,text,text,text,text,text),public.connect_whatsapp_process(uuid,text),public.connect_whatsapp_process_external(text,text),public.connect_whatsapp_delivery_status(text,text,text) to anon;
