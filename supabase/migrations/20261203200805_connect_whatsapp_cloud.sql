-- Reviewed WhatsApp Cloud ingress. Server secrets are never stored in public tables.
create extension if not exists pgcrypto with schema extensions;
alter table public.connect_integrations drop constraint if exists connect_external_provider_disabled;

create table public.connect_whatsapp_events(
 id uuid primary key default extensions.gen_random_uuid(), organization_id uuid not null references public.organizations(id),
 external_message_id text not null unique check(char_length(trim(external_message_id)) between 1 and 180), phone_number_id text not null check(char_length(trim(phone_number_id)) between 1 and 80),
 sender_hash text not null check(char_length(sender_hash)=64), recipient_ciphertext text not null check(char_length(recipient_ciphertext) between 32 and 4096), manager_link_id uuid references public.connect_manager_links(id),
 kind text not null check(kind in ('text','audio')), body text check(body is null or char_length(body)<=2000), audio_media_id text,
 status text not null default 'received' check(status in ('received','linked','queued','processing','processed','failed')), attempts integer not null default 0 check(attempts between 0 and 5),
 available_at timestamptz not null default now(), locked_at timestamptz, error_code text, received_at timestamptz not null default now(), processed_at timestamptz, conversation_id uuid
);
create table public.connect_whatsapp_outbox(
 id uuid primary key default extensions.gen_random_uuid(), organization_id uuid not null references public.organizations(id), in_reply_to_event_id uuid not null unique references public.connect_whatsapp_events(id),
 manager_link_id uuid not null references public.connect_manager_links(id), recipient_ciphertext text not null check(char_length(recipient_ciphertext) between 32 and 4096), body text not null check(char_length(body) between 1 and 2000),
 status text not null default 'queued' check(status in ('queued','sending','sent','delivered','read','failed','unknown','suppressed')), attempts integer not null default 0 check(attempts between 0 and 5),
 available_at timestamptz not null default now(), locked_at timestamptz, provider_message_id text unique, last_error text, created_at timestamptz not null default now(), sent_at timestamptz
);
create table public.connect_whatsapp_delivery_attempts(id uuid primary key default extensions.gen_random_uuid(),outbox_id uuid not null references public.connect_whatsapp_outbox(id) on delete cascade,attempt integer not null check(attempt>0),outcome text not null check(outcome in ('claimed','sent','failed','unknown','delivery')),details jsonb not null default '{}'::jsonb,created_at timestamptz not null default now());
alter table public.connect_whatsapp_events enable row level security;
alter table public.connect_whatsapp_outbox enable row level security;
alter table public.connect_whatsapp_delivery_attempts enable row level security;
revoke all on public.connect_whatsapp_events,public.connect_whatsapp_outbox,public.connect_whatsapp_delivery_attempts from public,anon,authenticated;
create unique index connect_whatsapp_receiver_unique on public.connect_integrations((config->>'phone_number_id')) where provider='whatsapp_cloud';
create index connect_whatsapp_queue_idx on public.connect_whatsapp_events(available_at,received_at) where status='queued';
create index connect_whatsapp_order_idx on public.connect_whatsapp_events(organization_id,manager_link_id,received_at) where status in ('queued','processing');
create index connect_whatsapp_outbox_queue_idx on public.connect_whatsapp_outbox(available_at,created_at) where status in ('queued','failed');

-- Explicit actor authorization is shared by interactive and durable channels.
create or replace function koinon_private.connect_assert_manager(p_organization_id uuid,p_user_id uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if p_organization_id is null or p_user_id is null or not exists(select 1 from public.organization_memberships m join public.organizations o on o.id=m.organization_id where m.organization_id=p_organization_id and m.user_id=p_user_id and m.active and m.role='gestor' and o.status='active') then raise exception 'active organization manager required'; end if;
end$$;
create or replace function koinon_private.save_person_as(p_actor_user_id uuid,p_person_id uuid,p_organization_id uuid,p_name text,p_status text,p_congregation_id uuid,p_phone text default null,p_email text default null,p_family_group_id uuid default null) returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_previous_status text;
begin
 perform koinon_private.connect_assert_manager(p_organization_id,p_actor_user_id); perform koinon_private.validate_person(p_name,p_status,p_phone,p_email,p_congregation_id,p_organization_id);
 if p_family_group_id is not null and not exists(select 1 from public.family_groups where id=p_family_group_id and organization_id=p_organization_id) then raise exception 'family group not found'; end if;
 if p_person_id is null then insert into public.people(organization_id,congregation_id,name,status,phone,email,family_group_id) values(p_organization_id,p_congregation_id,trim(p_name),p_status,nullif(trim(p_phone),''),nullif(lower(trim(p_email)),''),p_family_group_id) returning id into v_id;
 else select status into v_previous_status from public.people where id=p_person_id and organization_id=p_organization_id for update; if not found then raise exception 'person not found'; end if; update public.people set name=trim(p_name),status=p_status,congregation_id=p_congregation_id,phone=nullif(trim(p_phone),''),email=nullif(lower(trim(p_email)),''),family_group_id=p_family_group_id,updated_at=now() where id=p_person_id and organization_id=p_organization_id returning id into v_id; end if;
 insert into public.people_audit_log(organization_id,person_id,actor_user_id,action,details) values(p_organization_id,v_id,p_actor_user_id,case when p_person_id is null then 'person_created' else 'person_updated' end,jsonb_build_object('status',p_status,'channel','whatsapp_cloud'));
 return v_id;
end$$;

create or replace function koinon_private.connect_request_whatsapp_link(p_organization_id uuid,p_phone_hash text,p_verification_hash text) returns timestamptz language plpgsql security definer set search_path='' as $$
declare v_expiry timestamptz:=now()+interval '10 minutes';
begin
 perform koinon_private.connect_assert_manager(p_organization_id,auth.uid());
 if char_length(trim(coalesce(p_phone_hash,'')))<>64 or char_length(trim(coalesce(p_verification_hash,'')))<>64 then raise exception 'invalid link request'; end if;
 if exists(select 1 from public.connect_manager_links where organization_id=p_organization_id and user_id=auth.uid() and provider='whatsapp_cloud' and revoked_at is null and created_at>now()-interval '1 minute') then raise exception 'link request rate limit'; end if;
 if exists(select 1 from public.connect_manager_links where provider='whatsapp_cloud' and phone_hash=p_phone_hash and revoked_at is null and user_id<>auth.uid()) then raise exception 'phone already linked'; end if;
 insert into public.connect_manager_links(organization_id,user_id,provider,phone_hash,verification_hash,attempts,expires_at,used_at,revoked_at,created_at) values(p_organization_id,auth.uid(),'whatsapp_cloud',p_phone_hash,p_verification_hash,0,v_expiry,null,null,now()) on conflict(organization_id,user_id,provider) do update set phone_hash=excluded.phone_hash,verification_hash=excluded.verification_hash,attempts=0,expires_at=excluded.expires_at,used_at=null,revoked_at=null,created_at=now();
 return v_expiry;
end$$;
create or replace function koinon_private.connect_revoke_whatsapp_link(p_organization_id uuid) returns void language plpgsql security definer set search_path='' as $$begin perform koinon_private.connect_assert_manager(p_organization_id,auth.uid()); update public.connect_manager_links set revoked_at=now() where organization_id=p_organization_id and user_id=auth.uid() and provider='whatsapp_cloud' and revoked_at is null; end$$;

create or replace function koinon_private.connect_whatsapp_ingest(p_phone_number_id text,p_external_message_id text,p_sender_hash text,p_kind text,p_text text,p_audio_id text,p_link_code_hash text,p_recipient_ciphertext text,p_ingress_token_hash text) returns boolean language plpgsql security definer set search_path='' as $$
declare i public.connect_integrations%rowtype; l public.connect_manager_links%rowtype; e_id uuid;
begin
 if char_length(trim(coalesce(p_phone_number_id,''))) not between 1 and 80 or char_length(trim(coalesce(p_external_message_id,''))) not between 1 and 180 or p_kind not in ('text','audio') or char_length(trim(coalesce(p_sender_hash,'')))<>64 or char_length(trim(coalesce(p_link_code_hash,'')))<>64 or char_length(trim(coalesce(p_ingress_token_hash,'')))<>64 or char_length(trim(coalesce(p_recipient_ciphertext,''))) not between 32 and 4096 or (p_kind='text' and char_length(trim(coalesce(p_text,''))) not between 1 and 2000) or (p_kind='audio' and char_length(trim(coalesce(p_audio_id,'')))=0) then raise exception 'invalid webhook event'; end if;
 select * into i from public.connect_integrations where provider='whatsapp_cloud' and enabled and config->>'phone_number_id'=p_phone_number_id and config->>'ingress_token_hash'=p_ingress_token_hash for update; if not found then raise exception 'unknown or disabled whatsapp receiver'; end if;
 insert into public.connect_whatsapp_events(organization_id,external_message_id,phone_number_id,sender_hash,recipient_ciphertext,kind,body,audio_media_id) values(i.organization_id,p_external_message_id,p_phone_number_id,p_sender_hash,p_recipient_ciphertext,p_kind,case when p_kind='text' then trim(p_text) end,case when p_kind='audio' then p_audio_id end) on conflict(external_message_id) do nothing returning id into e_id; if e_id is null then return true; end if;
 select * into l from public.connect_manager_links where organization_id=i.organization_id and provider='whatsapp_cloud' and phone_hash=p_sender_hash and revoked_at is null order by created_at desc limit 1 for update;
 if not found then update public.connect_whatsapp_events set status='failed',error_code='unknown_sender',processed_at=now() where id=e_id; return true; end if;
 if l.used_at is null then
  if p_kind='text' and l.expires_at>now() and l.attempts<5 and p_link_code_hash=l.verification_hash then update public.connect_manager_links set used_at=now(),attempts=attempts+1 where id=l.id; update public.connect_whatsapp_events set status='linked',manager_link_id=l.id,processed_at=now() where id=e_id;
  else update public.connect_manager_links set attempts=attempts+1,revoked_at=case when attempts+1>=5 or l.expires_at<=now() then now() else null end where id=l.id; update public.connect_whatsapp_events set status='failed',error_code=case when l.expires_at<=now() then 'link_expired' else 'link_verification_failed' end,processed_at=now() where id=e_id; end if; return true;
 end if;
 perform koinon_private.connect_assert_manager(i.organization_id,l.user_id); update public.connect_whatsapp_events set status='queued',manager_link_id=l.id where id=e_id; return true;
exception when others then if e_id is not null then update public.connect_whatsapp_events set status='failed',error_code='authorization_failed',processed_at=now() where id=e_id; return true; end if; raise; end$$;

create or replace function koinon_private.connect_whatsapp_reply(p_event public.connect_whatsapp_events,p_link public.connect_manager_links,p_conversation_id uuid,p_text text,p_context jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
 perform koinon_private.connect_insert_message(p_event.organization_id,p_conversation_id,'assistant',p_text,null,jsonb_build_object('in_reply_to',p_event.external_message_id,'channel','whatsapp_cloud'));
 update public.connect_conversations set context=coalesce(p_context,'{}'::jsonb),last_message_at=now() where id=p_conversation_id and organization_id=p_event.organization_id;
 insert into public.connect_whatsapp_outbox(organization_id,in_reply_to_event_id,manager_link_id,recipient_ciphertext,body) values(p_event.organization_id,p_event.id,p_link.id,p_event.recipient_ciphertext,p_text);
end$$;

create or replace function koinon_private.connect_whatsapp_process(p_event_id uuid,p_ingress_token_hash text) returns boolean language plpgsql security definer set search_path='' as $$
declare e public.connect_whatsapp_events%rowtype; l public.connect_manager_links%rowtype; c_id uuid; ctx jsonb; pending public.connect_pending_actions%rowtype; action_id uuid; congregation_id uuid; congregation_name text; matches integer; person_id uuid; reply text; attempt integer;
begin
 select * into e from public.connect_whatsapp_events where id=p_event_id and status='queued' and available_at<=now() for update skip locked; if not found then return false; end if;
 if char_length(trim(coalesce(p_ingress_token_hash,'')))<>64 or not exists(select 1 from public.connect_integrations i where i.organization_id=e.organization_id and i.provider='whatsapp_cloud' and i.enabled and i.config->>'ingress_token_hash'=p_ingress_token_hash) then raise exception 'invalid worker credential'; end if;
 if exists(select 1 from public.connect_whatsapp_events earlier where earlier.organization_id=e.organization_id and earlier.manager_link_id=e.manager_link_id and earlier.status='queued' and earlier.received_at<e.received_at) then return false; end if;
 update public.connect_whatsapp_events set status='processing',locked_at=now(),attempts=attempts+1 where id=e.id returning attempts into attempt;
 begin
  select * into l from public.connect_manager_links where id=e.manager_link_id and organization_id=e.organization_id and used_at is not null and revoked_at is null for update; if not found then raise exception 'link_permission_revoked'; end if; perform koinon_private.connect_assert_manager(e.organization_id,l.user_id);
  select id,context into c_id,ctx from public.connect_conversations where organization_id=e.organization_id and user_id=l.user_id and provider='whatsapp_cloud' and channel='whatsapp_cloud' and status='active' and expires_at>now() order by last_message_at desc limit 1 for update;
  if c_id is null then insert into public.connect_conversations(organization_id,user_id,provider,channel,expires_at,context) values(e.organization_id,l.user_id,'whatsapp_cloud','whatsapp_cloud',now()+interval '24 hours','{}') returning id,context into c_id,ctx; end if;
  if exists(select 1 from public.connect_messages where organization_id=e.organization_id and external_message_id=e.external_message_id) then update public.connect_whatsapp_events set status='processed',processed_at=now(),conversation_id=c_id,locked_at=null where id=e.id; return true; end if;
  perform koinon_private.connect_insert_message(e.organization_id,c_id,'user',coalesce(e.body,'[áudio pendente]'),e.external_message_id,jsonb_build_object('channel','whatsapp_cloud'));
  update public.connect_pending_actions set status='expired' where organization_id=e.organization_id and conversation_id=c_id and user_id=l.user_id and status='pending' and expires_at<=now();
  select * into pending from public.connect_pending_actions where organization_id=e.organization_id and conversation_id=c_id and user_id=l.user_id and status='pending' order by created_at desc limit 1 for update;
  if e.kind='audio' then reply:='Recebi seu áudio, mas a transcrição ainda não está habilitada.';
  elsif found and lower(trim(e.body)) ~ '^(sim|confirmo|confirmar)[.!?]*$' then person_id:=koinon_private.save_person_as(l.user_id,null,e.organization_id,pending.payload->>'name',pending.payload->>'status',(pending.payload->>'congregation_id')::uuid); update public.connect_pending_actions set status='executed',executed_at=now() where id=pending.id; insert into public.connect_execution_log(organization_id,pending_action_id,actor_user_id,action_name,success,details) values(e.organization_id,pending.id,l.user_id,'create_person',true,jsonb_build_object('result_id',person_id)); ctx:='{}'; reply:=format('%s foi cadastrada com sucesso.',pending.payload->>'name');
  elsif found and lower(trim(e.body)) ~ '^(cancelar|cancelo|nao|não)[.!?]*$' then update public.connect_pending_actions set status='cancelled' where id=pending.id; ctx:='{}'; reply:='Cadastro cancelado.';
  elsif found then reply:='Há uma confirmação pendente para esta ação. Confirme ou cancele-a antes de enviar outro comando.';
  elsif ctx ? 'name' and ctx ? 'status' then select count(*) into matches from public.congregations where organization_id=e.organization_id and active and lower(name)=lower(regexp_replace(regexp_replace(trim(e.body),'^(na|no|da|do)[[:space:]]+','','i'),'[.!?]+$','','g')); if matches<>1 then reply:='Congregação não encontrada ou ambígua. Informe o nome exato.'; else select id,name into congregation_id,congregation_name from public.congregations where organization_id=e.organization_id and active and lower(name)=lower(regexp_replace(regexp_replace(trim(e.body),'^(na|no|da|do)[[:space:]]+','','i'),'[.!?]+$','','g')); insert into public.connect_pending_actions(organization_id,user_id,conversation_id,action_name,payload,nonce) values(e.organization_id,l.user_id,c_id,'create_person',jsonb_build_object('name',ctx->>'name','status',ctx->>'status','congregation_id',congregation_id::text),extensions.gen_random_uuid()) returning id into action_id; ctx:=ctx||jsonb_build_object('pending_action_id',action_id,'congregation_name',congregation_name); reply:=format('Confirma o cadastro de %s como %s da congregação %s? A confirmação expira em 10 minutos.',ctx->>'name',ctx->>'status',congregation_name); end if;
  elsif regexp_match(trim(e.body),'^cadastre[[:space:]]+(.+)[[:space:]]+como[[:space:]]+(visitante|membro)[.!?]*$','i') is not null then ctx:=jsonb_build_object('name',(regexp_match(trim(e.body),'^cadastre[[:space:]]+(.+)[[:space:]]+como[[:space:]]+(visitante|membro)[.!?]*$','i'))[1],'status',lower((regexp_match(trim(e.body),'^cadastre[[:space:]]+(.+)[[:space:]]+como[[:space:]]+(visitante|membro)[.!?]*$','i'))[2])); reply:='Em qual congregação?';
  else reply:='Use “Cadastre Maria Silva como visitante”.'; end if;
  perform koinon_private.connect_whatsapp_reply(e,l,c_id,reply,ctx); update public.connect_whatsapp_events set status='processed',processed_at=now(),conversation_id=c_id,locked_at=null where id=e.id; return true;
 exception when others then update public.connect_whatsapp_events set status=case when attempt>=5 then 'failed' else 'queued' end,error_code=SQLSTATE,available_at=case when attempt>=5 then now() else now()+make_interval(secs=>least(300,(2*power(2,attempt-1))::integer)) end,locked_at=null where id=e.id; return false;
 end;
end$$;

create or replace function koinon_private.connect_whatsapp_process_pending(p_ingress_token_hash text,p_limit integer default 20) returns integer language plpgsql security definer set search_path='' as $$
declare event_id uuid; total integer:=0;
begin
 if char_length(trim(coalesce(p_ingress_token_hash,'')))<>64 or p_limit not between 1 and 100 then raise exception 'invalid worker request'; end if;
 update public.connect_whatsapp_events set status='queued',locked_at=null,available_at=now(),error_code='worker_interrupted' where status='processing' and locked_at<now()-interval '5 minutes' and attempts<5;
 update public.connect_whatsapp_events set status='failed',locked_at=null,error_code='attempt_limit' where status='processing' and locked_at<now()-interval '5 minutes' and attempts>=5;
 for event_id in select id from public.connect_whatsapp_events where status='queued' and available_at<=now() order by received_at,id limit p_limit loop perform koinon_private.connect_whatsapp_process(event_id,p_ingress_token_hash); total:=total+1; end loop; return total;
end$$;

create or replace function koinon_private.connect_whatsapp_claim_outbox(p_ingress_token_hash text) returns jsonb language plpgsql security definer set search_path='' as $$
declare o public.connect_whatsapp_outbox%rowtype; l public.connect_manager_links%rowtype;
begin
 if char_length(trim(coalesce(p_ingress_token_hash,'')))<>64 then raise exception 'invalid worker credential'; end if;
 update public.connect_whatsapp_outbox set status='unknown',locked_at=null,last_error='send_result_unknown' where status='sending' and locked_at<now()-interval '2 minutes';
 select * into o from public.connect_whatsapp_outbox where status in ('queued','failed') and attempts<5 and available_at<=now() and exists(select 1 from public.connect_integrations i where i.organization_id=connect_whatsapp_outbox.organization_id and i.provider='whatsapp_cloud' and i.enabled and i.config->>'ingress_token_hash'=p_ingress_token_hash) order by created_at,id limit 1 for update skip locked; if not found then return null; end if;
 select * into l from public.connect_manager_links where id=o.manager_link_id and organization_id=o.organization_id and used_at is not null and revoked_at is null; if not found then update public.connect_whatsapp_outbox set status='suppressed',last_error='link_revoked' where id=o.id; return null; end if; perform koinon_private.connect_assert_manager(o.organization_id,l.user_id);
 update public.connect_whatsapp_outbox set status='sending',locked_at=now(),attempts=attempts+1 where id=o.id returning * into o; insert into public.connect_whatsapp_delivery_attempts(outbox_id,attempt,outcome) values(o.id,o.attempts,'claimed'); return jsonb_build_object('id',o.id,'recipient_ciphertext',o.recipient_ciphertext,'body',o.body,'attempt',o.attempts);
exception when others then return null; end$$;
create or replace function koinon_private.connect_whatsapp_record_send(p_outbox_id uuid,p_provider_message_id text,p_success boolean,p_error text,p_ingress_token_hash text) returns void language plpgsql security definer set search_path='' as $$
declare o public.connect_whatsapp_outbox%rowtype;
begin
 if p_outbox_id is null or char_length(trim(coalesce(p_ingress_token_hash,'')))<>64 or (p_success and char_length(trim(coalesce(p_provider_message_id,'')))=0) or (not p_success and char_length(trim(coalesce(p_error,'')))=0) then raise exception 'invalid send result'; end if;
 select * into o from public.connect_whatsapp_outbox where id=p_outbox_id and status='sending' and exists(select 1 from public.connect_integrations i where i.organization_id=connect_whatsapp_outbox.organization_id and i.provider='whatsapp_cloud' and i.enabled and i.config->>'ingress_token_hash'=p_ingress_token_hash) for update; if not found then raise exception 'outbox claim not found'; end if;
 if p_success then update public.connect_whatsapp_outbox set status='sent',provider_message_id=trim(p_provider_message_id),sent_at=now(),locked_at=null,last_error=null where id=o.id; insert into public.connect_whatsapp_delivery_attempts(outbox_id,attempt,outcome) values(o.id,o.attempts,'sent'); else update public.connect_whatsapp_outbox set status=case when attempts>=5 then 'failed' else 'queued' end,available_at=case when attempts>=5 then now() else now()+make_interval(secs=>least(300,(2*power(2,attempts-1))::integer)) end,locked_at=null,last_error=left(trim(p_error),200) where id=o.id; insert into public.connect_whatsapp_delivery_attempts(outbox_id,attempt,outcome,details) values(o.id,o.attempts,'failed',jsonb_build_object('error',left(trim(p_error),200))); end if;
end$$;
create or replace function koinon_private.connect_whatsapp_delivery_status(p_external_message_id text,p_status text,p_ingress_token_hash text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if char_length(trim(coalesce(p_external_message_id,''))) not between 1 and 180 or p_status not in ('sent','delivered','read','failed') or char_length(trim(coalesce(p_ingress_token_hash,'')))<>64 then raise exception 'invalid delivery event'; end if;
 update public.connect_whatsapp_outbox o set status=case when p_status='read' then 'read' when p_status='delivered' then 'delivered' when p_status='sent' then 'sent' else 'failed' end,locked_at=null,last_error=case when p_status='failed' then 'provider_failed' else last_error end where o.provider_message_id=p_external_message_id and exists(select 1 from public.connect_integrations i where i.organization_id=o.organization_id and i.provider='whatsapp_cloud' and i.enabled and i.config->>'ingress_token_hash'=p_ingress_token_hash) and (case o.status when 'read' then 4 when 'delivered' then 3 when 'sent' then 2 when 'sending' then 1 else 0 end) <= (case p_status when 'read' then 4 when 'delivered' then 3 when 'sent' then 2 else 0 end); return found;
end$$;

-- Public functions are SECURITY INVOKER; private schema is not exposed by PostgREST.
create or replace function public.connect_request_whatsapp_link(p_organization_id uuid,p_phone_hash text,p_verification_hash text) returns timestamptz language sql security invoker set search_path='' as $$select koinon_private.connect_request_whatsapp_link(p_organization_id,p_phone_hash,p_verification_hash)$$;
create or replace function public.connect_revoke_whatsapp_link(p_organization_id uuid) returns void language sql security invoker set search_path='' as $$select koinon_private.connect_revoke_whatsapp_link(p_organization_id)$$;
create or replace function public.connect_whatsapp_ingest(p_phone_number_id text,p_external_message_id text,p_sender_hash text,p_kind text,p_text text,p_audio_id text,p_link_code_hash text,p_recipient_ciphertext text,p_ingress_token_hash text) returns boolean language sql security invoker set search_path='' as $$select koinon_private.connect_whatsapp_ingest(p_phone_number_id,p_external_message_id,p_sender_hash,p_kind,p_text,p_audio_id,p_link_code_hash,p_recipient_ciphertext,p_ingress_token_hash)$$;
create or replace function public.connect_whatsapp_process_external(p_external_message_id text,p_ingress_token_hash text) returns boolean language plpgsql security invoker set search_path='' as $$declare event_id uuid; begin select id into event_id from public.connect_whatsapp_events where external_message_id=p_external_message_id; if event_id is null then return false; end if; return koinon_private.connect_whatsapp_process(event_id,p_ingress_token_hash); end$$;
create or replace function public.connect_whatsapp_process_pending(p_ingress_token_hash text,p_limit integer default 20) returns integer language sql security invoker set search_path='' as $$select koinon_private.connect_whatsapp_process_pending(p_ingress_token_hash,p_limit)$$;
create or replace function public.connect_whatsapp_claim_outbox(p_ingress_token_hash text) returns jsonb language sql security invoker set search_path='' as $$select koinon_private.connect_whatsapp_claim_outbox(p_ingress_token_hash)$$;
create or replace function public.connect_whatsapp_record_send(p_outbox_id uuid,p_provider_message_id text,p_success boolean,p_error text,p_ingress_token_hash text) returns void language sql security invoker set search_path='' as $$select koinon_private.connect_whatsapp_record_send(p_outbox_id,p_provider_message_id,p_success,p_error,p_ingress_token_hash)$$;
create or replace function public.connect_whatsapp_delivery_status(p_external_message_id text,p_status text,p_ingress_token_hash text) returns boolean language sql security invoker set search_path='' as $$select koinon_private.connect_whatsapp_delivery_status(p_external_message_id,p_status,p_ingress_token_hash)$$;
revoke all on function public.connect_request_whatsapp_link(uuid,text,text),public.connect_revoke_whatsapp_link(uuid) from public,anon;
grant execute on function public.connect_request_whatsapp_link(uuid,text,text),public.connect_revoke_whatsapp_link(uuid) to authenticated;
revoke all on function public.connect_whatsapp_ingest(text,text,text,text,text,text,text,text,text),public.connect_whatsapp_process_external(text,text),public.connect_whatsapp_process_pending(text,integer),public.connect_whatsapp_claim_outbox(text),public.connect_whatsapp_record_send(uuid,text,boolean,text,text),public.connect_whatsapp_delivery_status(text,text,text) from public,authenticated;
grant execute on function public.connect_whatsapp_ingest(text,text,text,text,text,text,text,text,text),public.connect_whatsapp_process_external(text,text),public.connect_whatsapp_process_pending(text,integer),public.connect_whatsapp_claim_outbox(text),public.connect_whatsapp_record_send(uuid,text,boolean,text,text),public.connect_whatsapp_delivery_status(text,text,text) to anon;
revoke all on function koinon_private.connect_assert_manager(uuid,uuid),koinon_private.save_person_as(uuid,uuid,uuid,text,text,uuid,text,text,uuid),koinon_private.connect_whatsapp_reply(public.connect_whatsapp_events,public.connect_manager_links,uuid,text,jsonb),koinon_private.connect_request_whatsapp_link(uuid,text,text),koinon_private.connect_revoke_whatsapp_link(uuid),koinon_private.connect_whatsapp_ingest(text,text,text,text,text,text,text,text,text),koinon_private.connect_whatsapp_process(uuid,text),koinon_private.connect_whatsapp_process_pending(text,integer),koinon_private.connect_whatsapp_claim_outbox(text),koinon_private.connect_whatsapp_record_send(uuid,text,boolean,text,text),koinon_private.connect_whatsapp_delivery_status(text,text,text) from public,anon,authenticated;
grant usage on schema koinon_private to anon,authenticated;
grant execute on function koinon_private.connect_request_whatsapp_link(uuid,text,text),koinon_private.connect_revoke_whatsapp_link(uuid) to authenticated;
grant execute on function koinon_private.connect_whatsapp_ingest(text,text,text,text,text,text,text,text,text),koinon_private.connect_whatsapp_process(uuid,text),koinon_private.connect_whatsapp_process_pending(text,integer),koinon_private.connect_whatsapp_claim_outbox(text),koinon_private.connect_whatsapp_record_send(uuid,text,boolean,text,text),koinon_private.connect_whatsapp_delivery_status(text,text,text) to anon;
