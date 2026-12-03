-- Apply only after review. This extends (and never replays) the applied Connect migration.
alter table public.connect_conversations add column if not exists channel text not null default 'web' check(channel in ('web','whatsapp_cloud'));
alter table public.connect_conversations add column if not exists context jsonb not null default '{}'::jsonb;
alter table public.connect_conversations add column if not exists last_message_at timestamptz not null default now();
alter table public.connect_messages add column if not exists metadata jsonb not null default '{}'::jsonb;
create table public.connect_manager_links(id uuid primary key default gen_random_uuid(),organization_id uuid not null references public.organizations(id),user_id uuid not null references auth.users(id),provider text not null check(provider='whatsapp_cloud'),phone_hash text not null,verification_hash text not null,attempts integer not null default 0 check(attempts between 0 and 5),expires_at timestamptz not null,revoked_at timestamptz,created_at timestamptz not null default now(),unique(organization_id,user_id,provider));
alter table public.connect_manager_links enable row level security;
revoke all on public.connect_manager_links from public,anon,authenticated;
grant select on public.connect_manager_links to authenticated;
create policy connect_manager_links_own_read on public.connect_manager_links for select to authenticated using(user_id=(select auth.uid()));
create index connect_conversations_memory_idx on public.connect_conversations(organization_id,user_id,last_message_at desc);
create index connect_manager_links_active_idx on public.connect_manager_links(phone_hash) where revoked_at is null;
comment on column public.connect_conversations.context is 'Minimized structured state: missing fields, idempotency key and pending action only. Retain for 30 days after closure.';
comment on table public.connect_manager_links is 'Hashed WhatsApp association; verification material must be one-time and expires. Retain revoked links for audit only.';

-- Only the existing authenticated conversation owner may write the durable transcript/context.
create function koinon_private.connect_store_turn(p_organization_id uuid,p_conversation_id uuid,p_role text,p_content text,p_context jsonb,p_external_message_id text default null,p_metadata jsonb default '{}'::jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
 perform koinon_private.connect_lock_conversation(p_organization_id,p_conversation_id);
 if p_role not in ('user','assistant','system') or char_length(trim(p_content)) not between 1 and 2000 or jsonb_typeof(p_context)<>'object' or octet_length(p_context::text)>4000 then raise exception 'invalid connect turn'; end if;
 insert into public.connect_messages(organization_id,conversation_id,role,content,external_message_id,metadata) values(p_organization_id,p_conversation_id,p_role,p_content,p_external_message_id,coalesce(p_metadata,'{}'::jsonb)) on conflict(organization_id,external_message_id) do nothing;
 update public.connect_conversations set context=p_context,last_message_at=now() where id=p_conversation_id and organization_id=p_organization_id and user_id=auth.uid();
end$$;
create function public.connect_store_turn(p_organization_id uuid,p_conversation_id uuid,p_role text,p_content text,p_context jsonb,p_external_message_id text default null,p_metadata jsonb default '{}'::jsonb) returns void language sql security invoker set search_path='' as $$select koinon_private.connect_store_turn(p_organization_id,p_conversation_id,p_role,p_content,p_context,p_external_message_id,p_metadata)$$;
revoke all on function koinon_private.connect_store_turn(uuid,uuid,text,text,jsonb,text,jsonb),public.connect_store_turn(uuid,uuid,text,text,jsonb,text,jsonb) from public,anon,authenticated;
grant execute on function public.connect_store_turn(uuid,uuid,text,text,jsonb,text,jsonb) to authenticated;
