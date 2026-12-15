-- Commercial courtesy is a separate, audited entitlement. It never records or implies a Pix payment.
alter table public.platform_audit_log drop constraint if exists platform_audit_log_action_check;
alter table public.platform_audit_log add constraint platform_audit_log_action_check check(action in (
  'membership_assigned','membership_revoked','organization_created','organization_updated',
  'organization_status_changed','congregation_created','congregation_updated','ai_metrics_viewed',
  'commercial_contract_recorded','commercial_payment_confirmed','commercial_courtesy_granted',
  'commercial_courtesy_revoked','organization_invite_created','organization_invite_revoked',
  'organization_invite_accepted','whatsapp_setup_updated'
));

create table public.organization_complimentary_access (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  reason text not null check (char_length(trim(reason)) between 10 and 500),
  granted_by uuid not null,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid,
  revoked_reason text check (revoked_reason is null or char_length(trim(revoked_reason)) between 10 and 500),
  check ((revoked_at is null) = (revoked_by is null)),
  check ((revoked_at is null) = (revoked_reason is null))
);
alter table public.organization_complimentary_access enable row level security;
revoke all on public.organization_complimentary_access from public, anon, authenticated;
grant select on public.organization_complimentary_access to authenticated;
create policy complimentary_access_platform_read on public.organization_complimentary_access
  for select to authenticated using (koinon_private.is_platform_administrator());

create or replace function koinon_private.grant_complimentary_access(
  p_organization_id uuid, p_reason text
) returns text language plpgsql security definer set search_path = '' as $$
declare
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_org_plan text;
  v_org_status text;
  v_contract_plan text;
  v_contract_status text;
  v_amount integer;
  v_actor uuid := koinon_private.current_identity_id();
  v_inserted uuid;
begin
  perform koinon_private.assert_platform_administrator();
  if p_organization_id is null or v_reason is null or char_length(v_reason) not between 10 and 500 then
    return 'invalid_request';
  end if;

  -- Lock contract before organization, matching record_contract's lock order.
  select c.plan_code, c.status, c.amount_cents
    into v_contract_plan, v_contract_status, v_amount
    from public.organization_contracts c
   where c.organization_id = p_organization_id
   for update;
  if not found then return 'contract_not_found'; end if;
  select o.plan_code, o.status into v_org_plan, v_org_status
    from public.organizations o where o.id = p_organization_id for update;
  if not found then return 'organization_not_found'; end if;
  if v_contract_plan is distinct from v_org_plan then return 'plan_mismatch'; end if;
  if v_amount is distinct from 0 or v_contract_status <> 'awaiting_payment' then return 'zero_value_contract_required'; end if;
  if v_org_status <> 'pending' then return 'organization_not_pending'; end if;

  insert into public.organization_complimentary_access as current_access
    (organization_id, reason, granted_by, granted_at, revoked_at, revoked_by, revoked_reason)
  values (p_organization_id, v_reason, v_actor, now(), null, null, null)
  on conflict (organization_id) do update set
    reason = excluded.reason, granted_by = excluded.granted_by, granted_at = excluded.granted_at,
    revoked_at = null, revoked_by = null, revoked_reason = null
  where current_access.revoked_at is not null
  returning organization_id into v_inserted;
  if not found then return 'complimentary_access_already_active'; end if;

  update public.organizations set status = 'active', updated_at = now()
   where id = p_organization_id and status = 'pending';
  if not found then raise exception 'organization status changed concurrently'; end if;

  insert into public.platform_audit_log(actor_user_id, action, organization_id, details)
  values (v_actor, 'commercial_courtesy_granted', p_organization_id,
          jsonb_build_object('reason', v_reason, 'plan_code', v_org_plan, 'amount_cents', 0));
  insert into public.platform_audit_log(actor_user_id, action, organization_id, details)
  values (v_actor, 'organization_status_changed', p_organization_id, jsonb_build_object('status', 'active', 'via', 'commercial_courtesy'));
  return 'ok';
end$$;

create or replace function koinon_private.revoke_complimentary_access(
  p_organization_id uuid, p_reason text
) returns text language plpgsql security definer set search_path = '' as $$
declare
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_org_plan text;
  v_org_status text;
  v_contract_plan text;
  v_contract_status text;
  v_actor uuid := koinon_private.current_identity_id();
begin
  perform koinon_private.assert_platform_administrator();
  if p_organization_id is null or v_reason is null or char_length(v_reason) not between 10 and 500 then
    return 'invalid_request';
  end if;
  select c.plan_code, c.status into v_contract_plan, v_contract_status
    from public.organization_contracts c where c.organization_id = p_organization_id for update;
  if not found then return 'contract_not_found'; end if;
  select o.plan_code, o.status into v_org_plan, v_org_status
    from public.organizations o where o.id = p_organization_id for update;
  if not found then return 'organization_not_found'; end if;
  perform 1 from public.organization_complimentary_access a
   where a.organization_id = p_organization_id and a.revoked_at is null for update;
  if not found then return 'complimentary_access_not_active'; end if;

  update public.organization_complimentary_access
     set revoked_at = now(), revoked_by = v_actor, revoked_reason = v_reason
   where organization_id = p_organization_id and revoked_at is null;

  if v_org_status = 'active' and not (
    v_contract_status = 'confirmed' and v_contract_plan = v_org_plan
  ) then
    update public.organizations set status = 'suspended', updated_at = now()
     where id = p_organization_id and status = 'active';
    insert into public.platform_audit_log(actor_user_id, action, organization_id, details)
    values (v_actor, 'organization_status_changed', p_organization_id, jsonb_build_object('status', 'suspended', 'via', 'commercial_courtesy_revocation'));
  end if;
  insert into public.platform_audit_log(actor_user_id, action, organization_id, details)
  values (v_actor, 'commercial_courtesy_revoked', p_organization_id, jsonb_build_object('reason', v_reason));
  return 'ok';
end$$;

create or replace function koinon_private.change_organization_status(p_organization_id uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform koinon_private.assert_platform_administrator();
  if p_organization_id is null or p_status is null or p_status not in ('active','suspended','pending') then raise exception 'invalid organization status'; end if;
  if p_status = 'active' and not (
    exists (
      select 1 from public.organization_contracts c join public.organizations o on o.id = c.organization_id
       where c.organization_id = p_organization_id and c.status = 'confirmed' and c.plan_code = o.plan_code
    ) or exists (
      select 1 from public.organization_complimentary_access a
      join public.organization_contracts c on c.organization_id = a.organization_id
      join public.organizations o on o.id = a.organization_id
       where a.organization_id = p_organization_id and a.revoked_at is null
         and c.amount_cents = 0 and c.plan_code = o.plan_code
    )
  ) then
    raise exception 'payment not confirmed';
  end if;
  update public.organizations set status = p_status, updated_at = now() where id = p_organization_id;
  if not found then raise exception 'organization not found'; end if;
  insert into public.platform_audit_log(actor_user_id, action, organization_id, details)
  values (koinon_private.current_identity_id(), 'organization_status_changed', p_organization_id, jsonb_build_object('status', p_status));
end$$;

create or replace function public.grant_organization_complimentary_access(p_organization_id uuid, p_reason text)
returns text language sql security invoker set search_path = '' as $$
  select koinon_private.grant_complimentary_access(p_organization_id, p_reason)
$$;
create or replace function public.revoke_organization_complimentary_access(p_organization_id uuid, p_reason text)
returns text language sql security invoker set search_path = '' as $$
  select koinon_private.revoke_complimentary_access(p_organization_id, p_reason)
$$;

revoke all on function koinon_private.grant_complimentary_access(uuid, text),
  koinon_private.revoke_complimentary_access(uuid, text),
  public.grant_organization_complimentary_access(uuid, text),
  public.revoke_organization_complimentary_access(uuid, text) from public, anon;
grant execute on function koinon_private.grant_complimentary_access(uuid, text),
  koinon_private.revoke_complimentary_access(uuid, text) to authenticated;
grant execute on function
  public.grant_organization_complimentary_access(uuid, text),
  public.revoke_organization_complimentary_access(uuid, text) to authenticated;
