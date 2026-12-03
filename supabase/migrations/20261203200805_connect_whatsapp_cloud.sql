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
