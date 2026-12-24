-- Evolution sem prazo: o gestor da igreja aceita o termo de risco e conecta sozinho.
-- As funções de piloto continuam sendo a única fronteira (gatilhos, claim, envio e Flow as
-- chamam), então só elas mudam. Nomes mantidos para não recriar quem depende delas.
-- Bloqueio pelo operador: linha em evolution_campaign_pilots com enabled = false.

create table koinon_whatsapp.evolution_terms_acceptances (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  terms_version text not null check (char_length(terms_version) between 1 and 40),
  accepted_by uuid not null,
  accepted_at timestamptz not null default now(),
  primary key (organization_id, terms_version)
);
alter table koinon_whatsapp.evolution_terms_acceptances enable row level security;
revoke all on koinon_whatsapp.evolution_terms_acceptances from public, anon, authenticated,
  service_role, koinon_whatsapp_gateway;

-- Versão vigente do aviso. Mudou o texto de risco? Suba a versão: cada igreja aceita de novo.
create function koinon_private.evolution_terms_version() returns text
language sql immutable set search_path = '' as $$ select '2026-12-24'::text $$;
revoke all on function koinon_private.evolution_terms_version()
  from public, anon, authenticated, service_role, koinon_whatsapp_gateway;

create function koinon_private.evolution_terms_accepted(p_organization_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from koinon_whatsapp.evolution_terms_acceptances a
    where a.organization_id = p_organization_id
      and a.terms_version = koinon_private.evolution_terms_version()
  ) and not exists (
    select 1 from koinon_whatsapp.evolution_campaign_pilots p
    where p.organization_id = p_organization_id and not p.enabled
  )
$$;
revoke all on function koinon_private.evolution_terms_accepted(uuid)
  from public, anon, authenticated, service_role, koinon_whatsapp_gateway;

-- Termo aceito libera sem prazo; um piloto antigo ainda válido continua valendo até vencer.
create or replace function koinon_private.evolution_campaign_pilot_enabled(p_organization_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select koinon_private.evolution_terms_accepted(p_organization_id) or exists (
    select 1 from koinon_whatsapp.evolution_campaign_pilots p
    where p.organization_id = p_organization_id and p.enabled and p.valid_until > now()
  )
$$;

-- Com o termo aceito não há lista de destinatários: o consentimento de cada pessoa continua
-- sendo verificado antes de todo envio (koinon_whatsapp.ineligibility).
create or replace function koinon_private.evolution_pilot_recipient_enabled(
  p_organization_id uuid, p_person_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select koinon_private.evolution_terms_accepted(p_organization_id) or exists (
    select 1
    from koinon_whatsapp.evolution_campaign_pilots p
    join koinon_whatsapp.evolution_campaign_pilot_recipients r
      on r.organization_id = p.organization_id
    where p.organization_id = p_organization_id and p.enabled and p.valid_until > now()
      and r.person_id = p_person_id and r.enabled and r.valid_until > now()
  )
$$;

create function public.evolution_terms_status(p_organization_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform koinon_private.assert_people_manager(p_organization_id);
  return jsonb_build_object(
    'version', koinon_private.evolution_terms_version(),
    'accepted', koinon_private.evolution_terms_accepted(p_organization_id),
    'blocked', exists (
      select 1 from koinon_whatsapp.evolution_campaign_pilots p
      where p.organization_id = p_organization_id and not p.enabled));
end$$;

create function public.accept_evolution_terms(p_organization_id uuid, p_version text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform koinon_private.assert_people_manager(p_organization_id);
  if p_version is distinct from koinon_private.evolution_terms_version() then
    raise exception 'evolution terms version changed';
  end if;
  insert into koinon_whatsapp.evolution_terms_acceptances
    (organization_id, terms_version, accepted_by)
  values (p_organization_id, p_version, auth.uid())
  on conflict do nothing;
end$$;

revoke all on function public.evolution_terms_status(uuid) from public, anon, service_role;
revoke all on function public.accept_evolution_terms(uuid, text) from public, anon, service_role;
grant execute on function public.evolution_terms_status(uuid) to authenticated;
grant execute on function public.accept_evolution_terms(uuid, text) to authenticated;
