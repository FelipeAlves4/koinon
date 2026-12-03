-- Global administration operations. This migration is incremental and must be applied once.
-- It intentionally exposes only organization administration metadata; pastoral data remains RLS protected.
alter table public.organizations
  add column if not exists trading_name text,
  add column if not exists responsible_name text,
  add column if not exists contact_email text,
  add column if not exists contact_phone text,
  add column if not exists city text,
  add column if not exists state text,
  add column if not exists plan_code text not null default 'essential'
    check (plan_code in ('essential','professional','premium'));

alter table public.congregations
  add column if not exists city text,
  add column if not exists state text,
  add column if not exists active boolean not null default true,
  add column if not exists updated_at timestamptz not null default now();

alter table public.platform_audit_log drop constraint if exists platform_audit_log_action_check;
alter table public.platform_audit_log add constraint platform_audit_log_action_check check(action in (
  'membership_assigned','membership_revoked','organization_created','organization_updated',
  'organization_status_changed','congregation_created','congregation_updated'
));

create index if not exists organizations_status_created_idx on public.organizations(status, created_at desc);
create index if not exists congregations_organization_active_idx on public.congregations(organization_id, active);
create index if not exists platform_audit_log_organization_created_idx on public.platform_audit_log(organization_id, created_at desc);

create or replace function koinon_private.assert_platform_administrator() returns void
language plpgsql security definer set search_path='' as $$
begin
  if not koinon_private.is_platform_administrator() then raise exception 'platform administrator required'; end if;
end$$;

create or replace function koinon_private.create_organization(
  p_name text, p_trading_name text default null, p_responsible_name text default null,
  p_contact_email text default null, p_contact_phone text default null, p_city text default null,
  p_state text default null, p_plan_code text default 'essential'
) returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
  perform koinon_private.assert_platform_administrator();
  if p_name is null or char_length(trim(p_name)) not between 1 and 160 then raise exception 'invalid organization name'; end if;
  if (p_trading_name is not null and char_length(trim(p_trading_name)) > 160) or (p_responsible_name is not null and char_length(trim(p_responsible_name)) > 160) or (p_contact_email is not null and (char_length(trim(p_contact_email)) > 254 or trim(p_contact_email) !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')) or (p_contact_phone is not null and char_length(trim(p_contact_phone)) > 32) or (p_city is not null and char_length(trim(p_city)) > 100) or (p_state is not null and trim(p_state) !~ '^[A-Za-z]{2}$') then raise exception 'invalid organization fields'; end if;
  if p_plan_code is null or p_plan_code not in ('essential','professional','premium') then raise exception 'invalid plan'; end if;
  insert into public.organizations(name,trading_name,responsible_name,contact_email,contact_phone,city,state,plan_code,status)
  values(trim(p_name),nullif(trim(p_trading_name),''),nullif(trim(p_responsible_name),''),nullif(trim(lower(p_contact_email)),''),nullif(trim(p_contact_phone),''),nullif(trim(p_city),''),nullif(upper(trim(p_state)),''),p_plan_code,'pending') returning id into v_id;
  insert into public.platform_audit_log(actor_user_id,action,organization_id,details)
  values(auth.uid(),'organization_created',v_id,jsonb_build_object('name',trim(p_name),'plan_code',p_plan_code));
  return v_id;
end$$;

create or replace function koinon_private.update_organization(
  p_organization_id uuid, p_name text, p_trading_name text default null, p_responsible_name text default null,
  p_contact_email text default null, p_contact_phone text default null, p_city text default null,
  p_state text default null, p_plan_code text default 'essential'
) returns void language plpgsql security definer set search_path='' as $$
begin
  perform koinon_private.assert_platform_administrator();
  if p_organization_id is null or p_name is null or char_length(trim(p_name)) not between 1 and 160 then raise exception 'invalid organization data'; end if;
  if (p_trading_name is not null and char_length(trim(p_trading_name)) > 160) or (p_responsible_name is not null and char_length(trim(p_responsible_name)) > 160) or (p_contact_email is not null and (char_length(trim(p_contact_email)) > 254 or trim(p_contact_email) !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')) or (p_contact_phone is not null and char_length(trim(p_contact_phone)) > 32) or (p_city is not null and char_length(trim(p_city)) > 100) or (p_state is not null and trim(p_state) !~ '^[A-Za-z]{2}$') then raise exception 'invalid organization fields'; end if;
  if p_plan_code is null or p_plan_code not in ('essential','professional','premium') then raise exception 'invalid plan'; end if;
  update public.organizations set name=trim(p_name),trading_name=nullif(trim(p_trading_name),''),responsible_name=nullif(trim(p_responsible_name),''),contact_email=nullif(trim(lower(p_contact_email)),''),contact_phone=nullif(trim(p_contact_phone),''),city=nullif(trim(p_city),''),state=nullif(upper(trim(p_state)),''),plan_code=p_plan_code,updated_at=now() where id=p_organization_id;
  if not found then raise exception 'organization not found'; end if;
  insert into public.platform_audit_log(actor_user_id,action,organization_id,details) values(auth.uid(),'organization_updated',p_organization_id,jsonb_build_object('plan_code',p_plan_code));
end$$;

create or replace function koinon_private.change_organization_status(p_organization_id uuid,p_status text) returns void
language plpgsql security definer set search_path='' as $$
begin
  perform koinon_private.assert_platform_administrator();
  if p_organization_id is null or p_status is null or p_status not in ('active','suspended','pending') then raise exception 'invalid organization status'; end if;
  update public.organizations set status=p_status,updated_at=now() where id=p_organization_id;
  if not found then raise exception 'organization not found'; end if;
  insert into public.platform_audit_log(actor_user_id,action,organization_id,details) values(auth.uid(),'organization_status_changed',p_organization_id,jsonb_build_object('status',p_status));
end$$;

create or replace function koinon_private.save_congregation(p_congregation_id uuid,p_organization_id uuid,p_name text,p_city text default null,p_state text default null,p_active boolean default true) returns uuid
language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_action text;
begin
  perform koinon_private.assert_platform_administrator();
  if p_organization_id is null or p_name is null or char_length(trim(p_name)) not between 1 and 160 or p_active is null or (p_city is not null and char_length(trim(p_city)) > 100) or (p_state is not null and trim(p_state) !~ '^[A-Za-z]{2}$') then raise exception 'invalid congregation data'; end if;
  if not exists(select 1 from public.organizations where id=p_organization_id) then raise exception 'organization not found'; end if;
  if p_congregation_id is null then
    insert into public.congregations(organization_id,name,city,state,active) values(p_organization_id,trim(p_name),nullif(trim(p_city),''),nullif(upper(trim(p_state)),''),p_active) returning id into v_id; v_action='congregation_created';
  else
    update public.congregations set name=trim(p_name),city=nullif(trim(p_city),''),state=nullif(upper(trim(p_state)),''),active=p_active,updated_at=now() where id=p_congregation_id and organization_id=p_organization_id returning id into v_id;
    if v_id is null then raise exception 'congregation not found'; end if; v_action='congregation_updated';
  end if;
  insert into public.platform_audit_log(actor_user_id,action,organization_id,details) values(auth.uid(),v_action,p_organization_id,jsonb_build_object('congregation_id',v_id,'active',p_active));
  return v_id;
end$$;

revoke all on function koinon_private.assert_platform_administrator() from public,anon,authenticated;
revoke all on function koinon_private.create_organization(text,text,text,text,text,text,text,text) from public,anon;
revoke all on function koinon_private.update_organization(uuid,text,text,text,text,text,text,text,text) from public,anon;
revoke all on function koinon_private.change_organization_status(uuid,text) from public,anon;
revoke all on function koinon_private.save_congregation(uuid,uuid,text,text,text,boolean) from public,anon;
grant execute on function koinon_private.assert_platform_administrator() to authenticated;
grant execute on function koinon_private.create_organization(text,text,text,text,text,text,text,text) to authenticated;
grant execute on function koinon_private.update_organization(uuid,text,text,text,text,text,text,text,text) to authenticated;
grant execute on function koinon_private.change_organization_status(uuid,text) to authenticated;
grant execute on function koinon_private.save_congregation(uuid,uuid,text,text,text,boolean) to authenticated;

-- Public wrappers are SECURITY INVOKER only; privileged work stays private.
create or replace function public.create_organization(p_name text,p_trading_name text default null,p_responsible_name text default null,p_contact_email text default null,p_contact_phone text default null,p_city text default null,p_state text default null,p_plan_code text default 'essential') returns uuid language sql security invoker set search_path='' as $$select koinon_private.create_organization(p_name,p_trading_name,p_responsible_name,p_contact_email,p_contact_phone,p_city,p_state,p_plan_code)$$;
create or replace function public.update_organization_administration(p_organization_id uuid,p_name text,p_trading_name text default null,p_responsible_name text default null,p_contact_email text default null,p_contact_phone text default null,p_city text default null,p_state text default null,p_plan_code text default 'essential') returns void language sql security invoker set search_path='' as $$select koinon_private.update_organization(p_organization_id,p_name,p_trading_name,p_responsible_name,p_contact_email,p_contact_phone,p_city,p_state,p_plan_code)$$;
create or replace function public.change_organization_status(p_organization_id uuid,p_status text) returns void language sql security invoker set search_path='' as $$select koinon_private.change_organization_status(p_organization_id,p_status)$$;
create or replace function public.save_congregation(p_congregation_id uuid,p_organization_id uuid,p_name text,p_city text default null,p_state text default null,p_active boolean default true) returns uuid language sql security invoker set search_path='' as $$select koinon_private.save_congregation(p_congregation_id,p_organization_id,p_name,p_city,p_state,p_active)$$;
revoke all on function public.create_organization(text,text,text,text,text,text,text,text),public.update_organization_administration(uuid,text,text,text,text,text,text,text,text),public.change_organization_status(uuid,text),public.save_congregation(uuid,uuid,text,text,text,boolean) from public,anon;
grant execute on function public.create_organization(text,text,text,text,text,text,text,text),public.update_organization_administration(uuid,text,text,text,text,text,text,text,text),public.change_organization_status(uuid,text),public.save_congregation(uuid,uuid,text,text,text,boolean) to authenticated;
