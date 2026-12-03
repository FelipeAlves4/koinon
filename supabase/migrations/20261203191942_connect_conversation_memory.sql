-- Apply only after review. Extends the already-applied Connect migration; never replay it.
alter table public.connect_conversations add column if not exists channel text not null default 'web' check(channel in ('web','whatsapp_cloud'));
alter table public.connect_conversations add column if not exists context jsonb not null default '{}'::jsonb;
alter table public.connect_conversations add column if not exists last_message_at timestamptz not null default now();
alter table public.connect_messages add column if not exists metadata jsonb not null default '{}'::jsonb;
create index if not exists connect_conversations_memory_idx on public.connect_conversations(organization_id,user_id,last_message_at desc);

-- Secrets are deliberately not selectable by authenticated clients.
create table public.connect_manager_links(id uuid primary key default gen_random_uuid(),organization_id uuid not null references public.organizations(id),user_id uuid not null references auth.users(id),provider text not null check(provider='whatsapp_cloud'),phone_hash text not null,verification_hash text not null,attempts integer not null default 0 check(attempts between 0 and 5),expires_at timestamptz not null,used_at timestamptz,revoked_at timestamptz,created_at timestamptz not null default now(),unique(organization_id,user_id,provider));
alter table public.connect_manager_links enable row level security;
revoke all on public.connect_manager_links from public,anon,authenticated;
create index connect_manager_links_active_idx on public.connect_manager_links(phone_hash) where revoked_at is null;
create unique index connect_manager_links_unique_phone_idx on public.connect_manager_links(provider,phone_hash) where revoked_at is null;
comment on column public.connect_conversations.context is 'Server-produced minimized context only; retention: remove 30 days after conversation closure.';
comment on table public.connect_manager_links is 'No frontend read/write. One-time hashed link verification, max five attempts, expiration and revocation.';

create or replace function koinon_private.connect_insert_message(p_organization_id uuid,p_conversation_id uuid,p_role text,p_content text,p_external_id text,p_metadata jsonb default '{}'::jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
 if p_role not in ('user','assistant','system') or char_length(trim(p_content)) not between 1 and 2000 or jsonb_typeof(p_metadata)<>'object' then raise exception 'invalid internal message'; end if;
 insert into public.connect_messages(organization_id,conversation_id,role,content,external_message_id,metadata) values(p_organization_id,p_conversation_id,p_role,p_content,p_external_id,p_metadata);
end$$;

create or replace function koinon_private.connect_reply(p_organization_id uuid,p_conversation_id uuid,p_request_id uuid,p_text text,p_context jsonb,p_pending_id uuid default null,p_status text default 'active') returns jsonb language plpgsql security definer set search_path='' as $$
begin
 update public.connect_conversations set context=coalesce(p_context,'{}'::jsonb),last_message_at=now() where id=p_conversation_id and organization_id=p_organization_id and user_id=auth.uid();
 perform koinon_private.connect_insert_message(p_organization_id,p_conversation_id,'assistant',p_text,null,jsonb_build_object('in_reply_to',p_request_id::text,'status',p_status));
 return jsonb_strip_nulls(jsonb_build_object('conversation_id',p_conversation_id,'text',p_text,'pending_action_id',p_pending_id,'status',p_status));
end$$;

-- This is the sole browser-callable write entrypoint: it accepts only a user message and stable request id.
create or replace function koinon_private.connect_receive(p_organization_id uuid,p_conversation_id uuid,p_message text,p_request_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_conversation uuid; v_context jsonb; v_pending public.connect_pending_actions%rowtype; v_existing text; v_match text[]; v_name text; v_status text; v_congregation_id uuid; v_congregation_name text; v_count integer; v_action uuid; v_result text; v_text text;
begin
 perform koinon_private.assert_people_manager(p_organization_id);
 if p_request_id is null or char_length(trim(coalesce(p_message,''))) not between 1 and 2000 then raise exception 'invalid connect message'; end if;
 if p_conversation_id is null then v_conversation:=koinon_private.connect_open(p_organization_id); else v_conversation:=p_conversation_id; perform koinon_private.connect_lock_conversation(p_organization_id,v_conversation); end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_organization_id::text||':'||v_conversation::text,0));
 select content into v_existing from public.connect_messages where organization_id=p_organization_id and external_message_id=p_request_id::text;
 if found then
  select content into v_text from public.connect_messages where organization_id=p_organization_id and conversation_id=v_conversation and role='assistant' and metadata->>'in_reply_to'=p_request_id::text order by created_at desc limit 1;
  return jsonb_build_object('conversation_id',v_conversation,'text',coalesce(v_text,'Mensagem já recebida.'),'status','replayed');
 end if;
 select context into v_context from public.connect_conversations where id=v_conversation and organization_id=p_organization_id and user_id=auth.uid() for update;
 if not found then raise exception 'active own conversation required'; end if;
 perform koinon_private.connect_insert_message(p_organization_id,v_conversation,'user',trim(p_message),p_request_id::text,'{}'::jsonb);
 update public.connect_pending_actions set status='expired' where organization_id=p_organization_id and conversation_id=v_conversation and user_id=auth.uid() and status='pending' and expires_at<=now();
 select * into v_pending from public.connect_pending_actions where organization_id=p_organization_id and conversation_id=v_conversation and user_id=auth.uid() and status='pending' order by created_at desc limit 1 for update;
 if found then
  if lower(trim(p_message)) ~ '^(sim|confirmo|confirmar)[.!?]*$' then
   v_result:=koinon_private.connect_resolve(p_organization_id,v_conversation,v_pending.id,true);
   v_text:=case v_result when 'executed' then format('%s foi cadastrada com sucesso.',v_pending.payload->>'name') when 'expired' then 'A confirmação expirou.' when 'failed' then 'O cadastro falhou e não foi concluído.' else 'A confirmação já foi processada.' end;
   return koinon_private.connect_reply(p_organization_id,v_conversation,p_request_id,v_text,'{}'::jsonb,null,v_result);
  elsif lower(trim(p_message)) ~ '^(cancelar|cancelo|nao|não)[.!?]*$' then
   v_result:=koinon_private.connect_resolve(p_organization_id,v_conversation,v_pending.id,false);
   return koinon_private.connect_reply(p_organization_id,v_conversation,p_request_id,case when v_result='cancelled' then 'Cadastro cancelado.' else 'A confirmação já foi processada.' end,'{}'::jsonb,null,v_result);
  end if;
  return koinon_private.connect_reply(p_organization_id,v_conversation,p_request_id,'Há uma confirmação pendente. Confirme ou cancele a ação atual.',v_context,v_pending.id,'pending');
 end if;
 if lower(p_message) like '%quantos visitantes%' then
  select count(*) into v_count from public.people where organization_id=p_organization_id and status='visitante' and created_at>=date_trunc('month',now());
  return koinon_private.connect_reply(p_organization_id,v_conversation,p_request_id,format('Foram cadastrados %s visitante(s) neste mês.',v_count),v_context,null,'active');
 end if;
 if lower(p_message) like '%tarefas%atrasad%' then
  select count(*) into v_count from public.care_tasks where organization_id=p_organization_id and status='pendente' and due_date<current_date;
  return koinon_private.connect_reply(p_organization_id,v_conversation,p_request_id,format('Há %s tarefa(s) de acompanhamento atrasada(s).',v_count),v_context,null,'active');
 end if;
 if v_context ? 'name' and v_context ? 'status' and not(v_context ? 'congregation_id') then
  select count(*) into v_count from public.congregations where organization_id=p_organization_id and active and lower(name)=lower(regexp_replace(trim(p_message),'^(na|no|da|do)[[:space:]]+','','i'));
  if v_count<>1 then return koinon_private.connect_reply(p_organization_id,v_conversation,p_request_id,'Congregação não encontrada ou ambígua. Informe o nome exato.',v_context,null,'awaiting_congregation'); end if;
  select id,name into v_congregation_id,v_congregation_name from public.congregations where organization_id=p_organization_id and active and lower(name)=lower(regexp_replace(trim(p_message),'^(na|no|da|do)[[:space:]]+','','i'));
  v_action:=koinon_private.connect_prepare(p_organization_id,v_conversation,'create_person',jsonb_build_object('name',v_context->>'name','status',v_context->>'status','congregation_id',v_congregation_id::text),(v_context->>'idempotency_key')::uuid);
  v_context:=jsonb_build_object('pending_action_id',v_action,'name',v_context->>'name','status',v_context->>'status','congregation_id',v_congregation_id,'congregation_name',v_congregation_name,'idempotency_key',v_context->>'idempotency_key');
  return koinon_private.connect_reply(p_organization_id,v_conversation,p_request_id,format('Confirma o cadastro de %s como %s da congregação %s?',v_context->>'name',v_context->>'status',v_congregation_name),v_context,v_action,'pending');
 end if;
 v_match:=regexp_match(trim(p_message),'^cadastre[[:space:]]+(.+)[[:space:]]+como[[:space:]]+(visitante|membro)(?:[[:space:]]+(?:da|do|na|no)[[:space:]]+(.+))?[.!?]*$','i');
 if v_match is null then return koinon_private.connect_reply(p_organization_id,v_conversation,p_request_id,'Use “Cadastre Maria Silva como visitante”.',v_context,null,'active'); end if;
 v_name:=trim(v_match[1]);v_status:=lower(v_match[2]);
 if coalesce(trim(v_match[3]),'')='' then return koinon_private.connect_reply(p_organization_id,v_conversation,p_request_id,'Em qual congregação?',jsonb_build_object('name',v_name,'status',v_status,'idempotency_key',gen_random_uuid()),null,'awaiting_congregation'); end if;
 select count(*) into v_count from public.congregations where organization_id=p_organization_id and active and lower(name)=lower(trim(v_match[3]));
 if v_count<>1 then return koinon_private.connect_reply(p_organization_id,v_conversation,p_request_id,'Congregação não encontrada ou ambígua. Informe o nome exato.',jsonb_build_object('name',v_name,'status',v_status,'idempotency_key',gen_random_uuid()),null,'awaiting_congregation'); end if;
 select id,name into v_congregation_id,v_congregation_name from public.congregations where organization_id=p_organization_id and active and lower(name)=lower(trim(v_match[3]));
 v_context:=jsonb_build_object('name',v_name,'status',v_status,'congregation_id',v_congregation_id,'congregation_name',v_congregation_name,'idempotency_key',gen_random_uuid());
 v_action:=koinon_private.connect_prepare(p_organization_id,v_conversation,'create_person',jsonb_build_object('name',v_name,'status',v_status,'congregation_id',v_congregation_id::text),(v_context->>'idempotency_key')::uuid);
 v_context:=v_context||jsonb_build_object('pending_action_id',v_action);
 return koinon_private.connect_reply(p_organization_id,v_conversation,p_request_id,format('Confirma o cadastro de %s como %s da congregação %s?',v_name,v_status,v_congregation_name),v_context,v_action,'pending');
end$$;

create or replace function public.connect_receive(p_organization_id uuid,p_conversation_id uuid,p_message text,p_request_id uuid) returns jsonb language sql security invoker set search_path='' as $$select koinon_private.connect_receive(p_organization_id,p_conversation_id,p_message,p_request_id)$$;
create or replace function public.connect_history(p_organization_id uuid,p_conversation_id uuid default null) returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_conversation uuid;
begin
 perform koinon_private.assert_people_manager(p_organization_id);
 select id into v_conversation from public.connect_conversations where organization_id=p_organization_id and user_id=auth.uid() and status='active' and expires_at>now() and (p_conversation_id is null or id=p_conversation_id) order by last_message_at desc limit 1;
 return jsonb_build_object('conversation_id',v_conversation,'conversations',coalesce((select jsonb_agg(jsonb_build_object('id',id,'created_at',created_at,'last_message_at',last_message_at) order by last_message_at desc) from public.connect_conversations where organization_id=p_organization_id and user_id=auth.uid() and status='active'),'[]'::jsonb),'messages',coalesce((select jsonb_agg(jsonb_build_object('id',id,'role',role,'content',content,'created_at',created_at) order by created_at) from public.connect_messages where organization_id=p_organization_id and conversation_id=v_conversation),'[]'::jsonb),'context',coalesce((select context from public.connect_conversations where id=v_conversation),'{}'::jsonb),'pending_action', (select jsonb_build_object('id',id,'action_name',action_name,'payload',payload,'expires_at',expires_at,'status',status) from public.connect_pending_actions where organization_id=p_organization_id and conversation_id=v_conversation and user_id=auth.uid() and status in ('pending','expired') order by created_at desc limit 1));
end$$;
revoke all on function koinon_private.connect_insert_message(uuid,uuid,text,text,text,jsonb),koinon_private.connect_reply(uuid,uuid,uuid,text,jsonb,uuid,text),koinon_private.connect_receive(uuid,uuid,text,uuid) from public,anon,authenticated;
revoke all on function public.connect_receive(uuid,uuid,text,uuid),public.connect_history(uuid,uuid) from public,anon,authenticated;
grant execute on function public.connect_receive(uuid,uuid,text,uuid),public.connect_history(uuid,uuid) to authenticated;
