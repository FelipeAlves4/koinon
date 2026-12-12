-- COMMERCIAL LAUNCH 01 · fluxo comercial mínimo e manual (sem gateway, sem cobrança automática).
-- Aditiva: contrato/plano com confirmação manual de Pix, convite seguro do primeiro gestor (token só em hash, uso único,
-- expiração), vínculo conta-igreja por convite e acompanhamento assistido do WhatsApp oficial. Evolution não existe aqui.
-- Toda escrita passa por funções privadas que exigem administração global (ou, no aceite do convite, a própria identidade).

alter table public.platform_audit_log drop constraint if exists platform_audit_log_action_check;
alter table public.platform_audit_log add constraint platform_audit_log_action_check check(action in (
  'membership_assigned','membership_revoked','organization_created','organization_updated',
  'organization_status_changed','congregation_created','congregation_updated','ai_metrics_viewed',
  'commercial_contract_recorded','commercial_payment_confirmed','organization_invite_created',
  'organization_invite_revoked','organization_invite_accepted','whatsapp_setup_updated'
));

-- ---------------------------------------------------------------------------------------------
-- Contrato (um por igreja). O plano da igreja continua em organizations.plan_code.
-- ---------------------------------------------------------------------------------------------
create table public.organization_contracts (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  plan_code text not null check (plan_code in ('essential','professional','premium')),
  payment_method text not null default 'pix' check (payment_method = 'pix'),
  status text not null default 'awaiting_payment' check (status in ('awaiting_payment','confirmed')),
  amount_cents integer check (amount_cents is null or amount_cents between 0 and 100000000),
  pix_reference text check (pix_reference is null or char_length(pix_reference) between 1 and 120),
  notes text check (notes is null or char_length(notes) <= 500),
  confirmed_at timestamptz,
  confirmed_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'confirmed') = (confirmed_at is not null and pix_reference is not null))
);
alter table public.organization_contracts enable row level security;
revoke all on public.organization_contracts from anon, authenticated;
grant select on public.organization_contracts to authenticated;
create policy contracts_platform_read on public.organization_contracts for select to authenticated
  using (koinon_private.is_platform_administrator());

-- ---------------------------------------------------------------------------------------------
-- Convites. O token (256 bits) é gerado pelo servidor Next e só o SHA-256 chega ao banco.
-- ---------------------------------------------------------------------------------------------
create table public.organization_invites (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  email text not null check (email = lower(email) and char_length(email) between 3 and 254),
  role text not null default 'gestor' check (role in ('gestor','lider','colaborador')),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  accepted_by uuid,
  revoked_at timestamptz
);
create index organization_invites_org_idx on public.organization_invites(organization_id, created_at desc);
alter table public.organization_invites enable row level security;
revoke all on public.organization_invites from anon, authenticated;
grant select (id, organization_id, email, role, expires_at, created_at, accepted_at, revoked_at) on public.organization_invites to authenticated;
create policy invites_platform_read on public.organization_invites for select to authenticated
  using (koinon_private.is_platform_administrator());

-- ---------------------------------------------------------------------------------------------
-- WhatsApp oficial (Meta Cloud API) por igreja: acompanhamento assistido. Nenhuma credencial é guardada aqui.
-- ---------------------------------------------------------------------------------------------
create table public.organization_whatsapp_setup (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  provider text not null default 'cloud' check (provider = 'cloud'),
  status text not null default 'not_started'
    check (status in ('not_started','collecting_data','waiting_meta','ready_to_connect','connected','blocked')),
  business_verified boolean not null default false,
  number_registered boolean not null default false,
  template_approved boolean not null default false,
  operator_has_credentials boolean not null default false,
  notes text check (notes is null or char_length(notes) <= 500),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table public.organization_whatsapp_setup enable row level security;
revoke all on public.organization_whatsapp_setup from anon, authenticated;
grant select on public.organization_whatsapp_setup to authenticated;
create policy whatsapp_setup_platform_read on public.organization_whatsapp_setup for select to authenticated
  using (koinon_private.is_platform_administrator());

-- ---------------------------------------------------------------------------------------------
-- Funções privadas (retornam códigos para a interface dar mensagens claras)
-- ---------------------------------------------------------------------------------------------
create or replace function koinon_private.record_contract(p_organization_id uuid, p_plan_code text, p_amount_cents integer default null, p_notes text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare v_old public.organization_contracts%rowtype;
begin
  perform koinon_private.assert_platform_administrator();
  if p_organization_id is null or p_plan_code is null or p_plan_code not in ('essential','professional','premium') then return 'invalid_request'; end if;
  if p_amount_cents is not null and p_amount_cents not between 0 and 100000000 then return 'invalid_amount'; end if;
  if p_notes is not null and char_length(p_notes) > 500 then return 'invalid_request'; end if;
  if not exists (select 1 from public.organizations o where o.id = p_organization_id) then return 'organization_not_found'; end if;
  select * into v_old from public.organization_contracts where organization_id = p_organization_id for update;
  if not found then
    insert into public.organization_contracts(organization_id, plan_code, amount_cents, notes)
    values (p_organization_id, p_plan_code, p_amount_cents, nullif(trim(p_notes), ''));
  else
    -- Trocar o plano invalida a confirmação anterior: o novo valor precisa de novo pagamento confirmado.
    update public.organization_contracts set
      plan_code = p_plan_code, amount_cents = p_amount_cents, notes = nullif(trim(p_notes), ''), updated_at = now(),
      status = case when v_old.plan_code = p_plan_code then v_old.status else 'awaiting_payment' end,
      confirmed_at = case when v_old.plan_code = p_plan_code then v_old.confirmed_at else null end,
      confirmed_by = case when v_old.plan_code = p_plan_code then v_old.confirmed_by else null end,
      pix_reference = case when v_old.plan_code = p_plan_code then v_old.pix_reference else null end
     where organization_id = p_organization_id;
  end if;
  update public.organizations set plan_code = p_plan_code, updated_at = now() where id = p_organization_id;
  insert into public.platform_audit_log(actor_user_id, action, organization_id, details)
  values (koinon_private.current_identity_id(), 'commercial_contract_recorded', p_organization_id, jsonb_build_object('plan_code', p_plan_code));
  return 'ok';
end$$;

create or replace function koinon_private.confirm_contract_payment(p_organization_id uuid, p_pix_reference text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_ref text := nullif(trim(coalesce(p_pix_reference, '')), '');
begin
  perform koinon_private.assert_platform_administrator();
  if p_organization_id is null or v_ref is null or char_length(v_ref) > 120 then return 'invalid_reference'; end if;
  if not exists (select 1 from public.organization_contracts c where c.organization_id = p_organization_id) then return 'contract_not_found'; end if;
  update public.organization_contracts set status = 'confirmed', pix_reference = v_ref, confirmed_at = now(),
         confirmed_by = koinon_private.current_identity_id(), updated_at = now()
   where organization_id = p_organization_id;
  insert into public.platform_audit_log(actor_user_id, action, organization_id, details)
  values (koinon_private.current_identity_id(), 'commercial_payment_confirmed', p_organization_id, jsonb_build_object('method', 'pix'));
  return 'ok';
end$$;

-- A ativação exige contrato com Pix confirmado; suspender e voltar a pendente continuam livres.
create or replace function koinon_private.change_organization_status(p_organization_id uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform koinon_private.assert_platform_administrator();
  if p_organization_id is null or p_status is null or p_status not in ('active','suspended','pending') then raise exception 'invalid organization status'; end if;
  if p_status = 'active' and not exists (
       select 1 from public.organization_contracts c join public.organizations o on o.id = c.organization_id
        where c.organization_id = p_organization_id and c.status = 'confirmed' and c.plan_code = o.plan_code) then
    raise exception 'payment not confirmed';
  end if;
  update public.organizations set status = p_status, updated_at = now() where id = p_organization_id;
  if not found then raise exception 'organization not found'; end if;
  insert into public.platform_audit_log(actor_user_id, action, organization_id, details)
  values (koinon_private.current_identity_id(), 'organization_status_changed', p_organization_id, jsonb_build_object('status', p_status));
end$$;

create or replace function koinon_private.create_invite(p_organization_id uuid, p_email text, p_role text, p_token_hash text, p_valid_hours integer default 72)
returns text language plpgsql security definer set search_path = '' as $$
declare v_email text := lower(trim(coalesce(p_email, '')));
begin
  perform koinon_private.assert_platform_administrator();
  if p_organization_id is null then return 'invalid_request'; end if;
  if p_role is null or p_role not in ('gestor','lider','colaborador') then return 'invalid_role'; end if;
  if char_length(v_email) not between 3 and 254 or v_email !~ '^[^[:space:]@<>]+@[^[:space:]@<>]+[.][^[:space:]@<>]+$' then return 'invalid_email'; end if;
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' or p_valid_hours is null or p_valid_hours not between 1 and 168 then return 'invalid_request'; end if;
  if not exists (select 1 from public.organizations o where o.id = p_organization_id) then return 'organization_not_found'; end if;
  if exists (select 1 from auth.users u join public.platform_administrators a on a.user_id = u.id where lower(u.email) = v_email) then return 'administrator_target'; end if;
  -- Um convite pendente por igreja e e-mail: o anterior deixa de valer.
  update public.organization_invites set revoked_at = now()
   where organization_id = p_organization_id and email = v_email and accepted_at is null and revoked_at is null;
  insert into public.organization_invites(organization_id, email, role, token_hash, expires_at, created_by)
  values (p_organization_id, v_email, p_role, p_token_hash, now() + make_interval(hours => p_valid_hours), koinon_private.current_identity_id());
  insert into public.platform_audit_log(actor_user_id, action, organization_id, details)
  values (koinon_private.current_identity_id(), 'organization_invite_created', p_organization_id, jsonb_build_object('role', p_role));
  return 'ok';
end$$;

create or replace function koinon_private.revoke_invite(p_invite_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  perform koinon_private.assert_platform_administrator();
  update public.organization_invites set revoked_at = now()
   where id = p_invite_id and accepted_at is null and revoked_at is null returning organization_id into v_org;
  if v_org is null then return 'invite_not_found'; end if;
  insert into public.platform_audit_log(actor_user_id, action, organization_id, details)
  values (koinon_private.current_identity_id(), 'organization_invite_revoked', v_org, '{}'::jsonb);
  return 'ok';
end$$;

-- Aceite do convite: a identidade vem da sessão (nunca de parâmetro). Exige token válido E o e-mail confirmado da conta
-- igual ao do convite. Resposta única 'invalid' para token inexistente, usado, revogado, expirado ou de outra conta.
-- Não exige o aceite jurídico: o vínculo não concede dado algum; o acesso aos dados continua atrás do portão de aceite.
create or replace function koinon_private.accept_invite(p_token_hash text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_identity uuid := koinon_private.current_identity_id(); v_email text; v_invite public.organization_invites%rowtype;
begin
  if v_identity is null then return 'not_authenticated'; end if;
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then return 'invalid'; end if;
  select lower(u.email) into v_email from auth.users u where u.id = v_identity and u.email_confirmed_at is not null;
  if v_email is null then return 'invalid'; end if;
  select * into v_invite from public.organization_invites where token_hash = p_token_hash for update;
  if not found or v_invite.accepted_at is not null or v_invite.revoked_at is not null or v_invite.expires_at <= now()
     or v_invite.email <> v_email then return 'invalid'; end if;
  if exists (select 1 from public.platform_administrators a where a.user_id = v_identity) then return 'invalid'; end if;
  insert into public.organization_memberships(organization_id, user_id, role, active)
  values (v_invite.organization_id, v_identity, v_invite.role, true)
  on conflict (organization_id, user_id) do update set role = excluded.role, active = true;
  update public.organization_invites set accepted_at = now(), accepted_by = v_identity where id = v_invite.id;
  insert into public.platform_audit_log(actor_user_id, action, organization_id, target_user_id, details)
  values (v_identity, 'organization_invite_accepted', v_invite.organization_id, v_identity, jsonb_build_object('role', v_invite.role));
  return 'ok';
end$$;

create or replace function koinon_private.save_whatsapp_setup(p_organization_id uuid, p_status text, p_business_verified boolean,
  p_number_registered boolean, p_template_approved boolean, p_operator_has_credentials boolean, p_notes text default null)
returns text language plpgsql security definer set search_path = '' as $$
begin
  perform koinon_private.assert_platform_administrator();
  if p_organization_id is null or p_status is null
     or p_status not in ('not_started','collecting_data','waiting_meta','ready_to_connect','connected','blocked')
     or p_business_verified is null or p_number_registered is null or p_template_approved is null or p_operator_has_credentials is null
     or (p_notes is not null and char_length(p_notes) > 500) then return 'invalid_request'; end if;
  if not exists (select 1 from public.organizations o where o.id = p_organization_id) then return 'organization_not_found'; end if;
  -- "Roteiro concluído" (código 'connected') só com todo o roteiro cumprido; não prova conexão operacional.
  if p_status = 'connected' and not (p_business_verified and p_number_registered and p_template_approved and p_operator_has_credentials) then
    return 'checklist_incomplete';
  end if;
  insert into public.organization_whatsapp_setup(organization_id, status, business_verified, number_registered, template_approved,
         operator_has_credentials, notes, updated_by)
  values (p_organization_id, p_status, p_business_verified, p_number_registered, p_template_approved, p_operator_has_credentials,
          nullif(trim(p_notes), ''), koinon_private.current_identity_id())
  on conflict (organization_id) do update set status = excluded.status, business_verified = excluded.business_verified,
    number_registered = excluded.number_registered, template_approved = excluded.template_approved,
    operator_has_credentials = excluded.operator_has_credentials, notes = excluded.notes, updated_at = now(), updated_by = excluded.updated_by;
  insert into public.platform_audit_log(actor_user_id, action, organization_id, details)
  values (koinon_private.current_identity_id(), 'whatsapp_setup_updated', p_organization_id, jsonb_build_object('status', p_status));
  return 'ok';
end$$;

revoke all on function koinon_private.record_contract(uuid, text, integer, text),
  koinon_private.confirm_contract_payment(uuid, text),
  koinon_private.create_invite(uuid, text, text, text, integer),
  koinon_private.revoke_invite(uuid),
  koinon_private.accept_invite(text),
  koinon_private.save_whatsapp_setup(uuid, text, boolean, boolean, boolean, boolean, text) from public, anon;
grant execute on function koinon_private.record_contract(uuid, text, integer, text),
  koinon_private.confirm_contract_payment(uuid, text),
  koinon_private.create_invite(uuid, text, text, text, integer),
  koinon_private.revoke_invite(uuid),
  koinon_private.accept_invite(text),
  koinon_private.save_whatsapp_setup(uuid, text, boolean, boolean, boolean, boolean, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- API pública: wrappers SECURITY INVOKER sem SQL privilegiado.
-- ---------------------------------------------------------------------------------------------
create or replace function public.record_organization_contract(p_organization_id uuid, p_plan_code text, p_amount_cents integer default null, p_notes text default null)
returns text language sql security invoker set search_path = '' as $$ select koinon_private.record_contract(p_organization_id, p_plan_code, p_amount_cents, p_notes) $$;
create or replace function public.confirm_organization_payment(p_organization_id uuid, p_pix_reference text)
returns text language sql security invoker set search_path = '' as $$ select koinon_private.confirm_contract_payment(p_organization_id, p_pix_reference) $$;
create or replace function public.create_organization_invite(p_organization_id uuid, p_email text, p_role text, p_token_hash text, p_valid_hours integer default 72)
returns text language sql security invoker set search_path = '' as $$ select koinon_private.create_invite(p_organization_id, p_email, p_role, p_token_hash, p_valid_hours) $$;
create or replace function public.revoke_organization_invite(p_invite_id uuid)
returns text language sql security invoker set search_path = '' as $$ select koinon_private.revoke_invite(p_invite_id) $$;
create or replace function public.accept_organization_invite(p_token_hash text)
returns text language sql security invoker set search_path = '' as $$ select koinon_private.accept_invite(p_token_hash) $$;
create or replace function public.save_organization_whatsapp_setup(p_organization_id uuid, p_status text, p_business_verified boolean,
  p_number_registered boolean, p_template_approved boolean, p_operator_has_credentials boolean, p_notes text default null)
returns text language sql security invoker set search_path = '' as $$
  select koinon_private.save_whatsapp_setup(p_organization_id, p_status, p_business_verified, p_number_registered, p_template_approved, p_operator_has_credentials, p_notes) $$;

revoke all on function public.record_organization_contract(uuid, text, integer, text),
  public.confirm_organization_payment(uuid, text),
  public.create_organization_invite(uuid, text, text, text, integer),
  public.revoke_organization_invite(uuid),
  public.accept_organization_invite(text),
  public.save_organization_whatsapp_setup(uuid, text, boolean, boolean, boolean, boolean, text) from public, anon;
grant execute on function public.record_organization_contract(uuid, text, integer, text),
  public.confirm_organization_payment(uuid, text),
  public.create_organization_invite(uuid, text, text, text, integer),
  public.revoke_organization_invite(uuid),
  public.accept_organization_invite(text),
  public.save_organization_whatsapp_setup(uuid, text, boolean, boolean, boolean, boolean, text) to authenticated;

-- Estado real do canal (fonte existente: public.whatsapp_channels, mantida pelo backend). Só metadado operacional, sem
-- identificadores externos, e só para a administração global (a RLS da tabela continua restrita ao gestor da igreja).
create or replace function koinon_private.whatsapp_channel_status(p_organization_id uuid)
returns table(provider text, state text, simulated boolean, last_state_change_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  perform koinon_private.assert_platform_administrator();
  return query select c.provider, c.state, c.simulated, c.last_state_change_at
    from public.whatsapp_channels c where c.organization_id = p_organization_id order by c.updated_at desc limit 5;
end$$;
revoke all on function koinon_private.whatsapp_channel_status(uuid) from public, anon;
grant execute on function koinon_private.whatsapp_channel_status(uuid) to authenticated;
create or replace function public.organization_whatsapp_channel_status(p_organization_id uuid)
returns table(provider text, state text, simulated boolean, last_state_change_at timestamptz)
language sql security invoker set search_path = '' as $$ select * from koinon_private.whatsapp_channel_status(p_organization_id) $$;
revoke all on function public.organization_whatsapp_channel_status(uuid) from public, anon;
grant execute on function public.organization_whatsapp_channel_status(uuid) to authenticated;
