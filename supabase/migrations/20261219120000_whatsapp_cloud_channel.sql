-- WA 02: Meta Cloud API as a provider of the Communication Center (channels with provider 'cloud').
-- Additive. Reuses the Sprint 03 data: whatsapp_connections (organization <-> WABA <-> number),
-- koinon_whatsapp.credentials (token encrypted by the backend), whatsapp_templates (approved by Meta,
-- registered by the operator) and koinon_whatsapp.contacts (last inbound = the 24 h window, opt-out).
-- Nothing here returns a phone number to a caller other than the existing recipient function, and the
-- ciphertext is only returned to the least-privilege gateway, never to a user role.

-- The organization's operator-configured Cloud number (null when none): the channel external id.
create function koinon_whatsapp.channel_cloud_connection(p_organization_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('phoneNumberId', w.phone_number_id, 'wabaId', w.waba_id)
  from public.whatsapp_connections w
  join koinon_whatsapp.credentials k on k.organization_id = w.organization_id
  join public.organizations o on o.id = w.organization_id and o.status = 'active'
  where w.organization_id = p_organization_id and w.state <> 'desconectado' and not w.paused
$$;

-- Ciphertext of the token for ONE registered cloud channel; the organization comes from the stored
-- channel, never from the caller. The number must still belong to that same organization.
create function koinon_whatsapp.channel_cloud_credential(p_external_instance_id text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('organizationId', c.organization_id, 'wabaId', w.waba_id,
                            'ciphertext', k.token_ciphertext)
  from public.whatsapp_channels c
  join public.organizations o on o.id = c.organization_id and o.status = 'active'
  join public.whatsapp_connections w
    on w.organization_id = c.organization_id and w.phone_number_id = c.external_instance_id
   and w.state <> 'desconectado' and not w.paused
  join koinon_whatsapp.credentials k on k.organization_id = w.organization_id
  where c.provider = 'cloud' and c.external_instance_id = p_external_instance_id
    and c.state not in ('disconnected', 'failed')
    and not coalesce((select s.paused from koinon_whatsapp.settings s limit 1), false)
$$;

-- Same eligibility as channel_recipient, but with the Cloud API rules: p_kind 'modelo' (approved
-- template, no window) or 'livre' (free text: only inside 24 h of the person's last message).
create function koinon_whatsapp.channel_recipient(
  p_organization_id uuid, p_person_id uuid, p_purpose text, p_kind text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_reason text; v_phone text;
begin
  if p_kind is null or p_kind not in ('modelo', 'livre')
     or p_purpose is null or p_purpose not in ('acolhimento', 'eventos', 'comunicados')
     or not exists (select 1 from public.organizations
                    where id = p_organization_id and status = 'active') then
    return jsonb_build_object('reason', 'nao_permitido', 'phone', null);
  end if;
  v_reason := koinon_whatsapp.ineligibility(p_organization_id, p_person_id, p_purpose, p_kind);
  if v_reason is not null then
    return jsonb_build_object('reason', v_reason, 'phone', null);
  end if;
  select regexp_replace(phone, '[^0-9]', '', 'g') into v_phone from public.people
  where id = p_person_id and organization_id = p_organization_id;
  return jsonb_build_object('reason', null, 'phone', v_phone);
end$$;

-- Approved templates of the organization (what a manager may choose). 'texts' = positions that need
-- a free value typed by the manager (variable 'texto').
create function koinon_whatsapp.channel_templates_list(p_organization_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'language', t.language,
    'category', t.category, 'purpose', t.purpose, 'body', t.body,
    'textPositions', (select coalesce(jsonb_agg(i order by i), '[]'::jsonb)
                      from generate_series(1, coalesce(array_length(t.variables, 1), 0)) i
                      where t.variables[i] = 'texto')) order by t.name, t.language), '[]'::jsonb)
  from public.whatsapp_templates t
  join public.organizations o on o.id = t.organization_id and o.status = 'active'
  where t.organization_id = p_organization_id and t.status = 'approved'
$$;

-- Parameters of one approved template for one person of the same organization (validated by the
-- same function the campaigns use). Null when the template or the person is not valid.
create function koinon_whatsapp.channel_template_render(
  p_organization_id uuid, p_person_id uuid, p_template_id uuid, p_texts jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  m record;
  v_name text; v_congregation text; v_church text;
  r record;
begin
  select x.name, g.name into v_name, v_congregation
  from public.people x
  left join public.congregations g
    on g.id = x.congregation_id and g.organization_id = x.organization_id
  where x.id = p_person_id and x.organization_id = p_organization_id;
  if not found then return null; end if;
  select o.name into v_church from public.organizations o
  where o.id = p_organization_id and o.status = 'active';
  if v_church is null then return null; end if;
  select * into m from koinon_private.whatsapp_message(p_organization_id,
    jsonb_build_object('kind', 'template', 'templateId', p_template_id,
                       'texts', coalesce(p_texts, '{}'::jsonb)));
  select * into r from koinon_private.whatsapp_render(
    m.body, m.variables, m.texts, v_name, v_church, v_congregation);
  return jsonb_build_object('name', m.template_name, 'purpose', m.purpose,
    'language', (select t.language from public.whatsapp_templates t where t.id = m.template_id),
    'parameters', r.parameters, 'renderedLength', char_length(r.rendered));
exception when others then
  return null;      -- malformed ids/texts, other tenant's template, not approved: all the same answer
end$$;

-- Inbound message from the Cloud API: history row (dedup, tenant resolved from the stored channel for the
-- receiving number) plus the 24 h window and opt-out keywords of the existing Sprint 03 rule. The body is
-- passed only to detect a short keyword and is never stored. A number nobody configured changes nothing.
create function koinon_whatsapp.channel_cloud_inbound(
  p_phone_number_id text, p_message_id text, p_from text, p_text text, p_occurred_at timestamptz)
returns text language plpgsql security definer set search_path = '' as $$
declare v_result text;
begin
  if p_phone_number_id is null or p_message_id is null or p_occurred_at is null then
    return 'invalid';
  end if;
  v_result := koinon_whatsapp.channel_ingest_event('cloud', p_phone_number_id,
    'cloud:' || p_phone_number_id || ':message_inbound:' || p_message_id, 'message_inbound',
    p_occurred_at, null, p_message_id, null, null);
  if v_result <> 'unknown_instance' then
    perform koinon_whatsapp.ingest_inbound(p_phone_number_id, p_message_id, p_from, p_text,
                                           p_occurred_at);
  end if;
  return v_result;
end$$;

revoke all on function
  koinon_whatsapp.channel_cloud_connection(uuid),
  koinon_whatsapp.channel_cloud_inbound(text, text, text, text, timestamptz),
  koinon_whatsapp.channel_cloud_credential(text),
  koinon_whatsapp.channel_recipient(uuid, uuid, text, text),
  koinon_whatsapp.channel_templates_list(uuid),
  koinon_whatsapp.channel_template_render(uuid, uuid, uuid, jsonb)
  from public, anon, authenticated;
grant execute on function
  koinon_whatsapp.channel_cloud_connection(uuid),
  koinon_whatsapp.channel_cloud_inbound(text, text, text, text, timestamptz),
  koinon_whatsapp.channel_cloud_credential(text),
  koinon_whatsapp.channel_recipient(uuid, uuid, text, text),
  koinon_whatsapp.channel_templates_list(uuid),
  koinon_whatsapp.channel_template_render(uuid, uuid, uuid, jsonb)
  to koinon_whatsapp_gateway;
