-- PX 06 · bloco 1: vínculo por e-mail (administrador global), sobre o seed sintético descartável.
begin;
select set_config('px.admin', :'platform_admin', false);
select set_config('px.manager_a', :'manager_a', false);
select set_config('px.collaborator', :'collaborator', false);

create function pg_temp.become(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object(
    'sub', current_setting('px.' || p_user), 'role', 'authenticated',
    'iss', 'http://127.0.0.1:54321/auth/v1', 'aud', 'authenticated')::text, true);
$$;
create function pg_temp.assert(p_ok boolean, p_message text) returns void language plpgsql as $$
begin if p_ok is not true then raise exception 'assertion failed: %', p_message; end if; end$$;
grant execute on function pg_temp.become(text), pg_temp.assert(boolean, text) to authenticated;

set local role authenticated;
do $$
declare
  alpha constant uuid := '11111111-1111-4111-8111-111111111111';
  beta constant uuid := '22222222-2222-4222-8222-222222222222';
  v text;
  before_count integer;
begin
  -- Um gestor não usa a função.
  perform pg_temp.become('manager_a');
  begin
    perform public.assign_organization_membership_by_email(alpha, 'colleague-alpha@koinon.invalid', 'colaborador', true);
    raise exception 'manager must not assign by email';
  exception when others then
    if sqlerrm not like '%platform administrator required%' then raise; end if;
  end;

  perform pg_temp.become('admin');
  perform pg_temp.assert(public.assign_organization_membership_by_email(alpha, '  COLLEAGUE-ALPHA@koinon.invalid ', 'lider', true) = 'ok', 'assign ok (case/space insensitive)');
  perform pg_temp.assert((select role from public.organization_memberships
     where organization_id = alpha and user_id = current_setting('px.collaborator')::uuid) = 'lider', 'role changed');
  perform pg_temp.assert(public.assign_organization_membership_by_email(beta, 'colleague-alpha@koinon.invalid', 'colaborador', true) = 'ok', 'second organization ok');
  perform pg_temp.assert(public.assign_organization_membership_by_email(beta, 'colleague-alpha@koinon.invalid', 'colaborador', false) = 'ok', 'revoke ok');
  perform pg_temp.assert((select active from public.organization_memberships
     where organization_id = beta and user_id = current_setting('px.collaborator')::uuid) = false, 'revoked');

  -- Códigos amigáveis, sem exceção e sem gravar nada.
  select count(*) into before_count from public.organization_memberships;
  perform pg_temp.assert(public.assign_organization_membership_by_email(alpha, 'ninguem@koinon.invalid', 'gestor', true) = 'account_not_found', 'unknown account');
  perform pg_temp.assert(public.assign_organization_membership_by_email(alpha, 'admin@koinon.invalid', 'gestor', true) = 'administrator_target', 'administrator target');
  perform pg_temp.assert(public.assign_organization_membership_by_email(alpha, 'isto não é e-mail', 'gestor', true) = 'invalid_email', 'invalid email');
  perform pg_temp.assert(public.assign_organization_membership_by_email(alpha, 'colleague-alpha@koinon.invalid', 'dono', true) = 'invalid_role', 'invalid role');
  perform pg_temp.assert(public.assign_organization_membership_by_email('99999999-9999-4999-8999-999999999999', 'colleague-alpha@koinon.invalid', 'gestor', true) = 'organization_not_found', 'unknown organization');
  perform pg_temp.assert((select count(*) from public.organization_memberships) = before_count, 'rejections write nothing');
  perform pg_temp.assert((select count(*) from public.platform_audit_log where action = 'membership_assigned') >= 2, 'audited');

  -- Um colaborador também não.
  perform pg_temp.become('collaborator');
  begin
    perform public.assign_organization_membership_by_email(alpha, 'manager-beta@koinon.invalid', 'gestor', true);
    raise exception 'collaborator must not assign by email';
  exception when others then
    if sqlerrm not like '%platform administrator required%' then raise; end if;
  end;
end$$;
rollback;
