-- PX 06 · bloco 1: o administrador global atribui vínculos informando o e-mail da conta, não um UUID.
-- Somente leitura de auth.users por busca EXATA (nunca lista contas), só para administrador global ativo.
-- A decisão é devolvida como código (text) para a interface dar uma mensagem amigável; a gravação e a
-- auditoria continuam em koinon_private.assign_membership (mesmas travas: sem autoatribuição, sem
-- administrador como alvo, função válida, organização existente). Nada muda nas regras existentes.
create or replace function koinon_private.assign_membership_by_email(
  p_organization_id uuid, p_email text, p_role text, p_active boolean default true)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_user uuid;
begin
  if not koinon_private.is_platform_administrator() then raise exception 'platform administrator required'; end if;
  if p_organization_id is null or p_active is null then return 'invalid_request'; end if;
  if p_role is null or p_role not in ('gestor', 'lider', 'colaborador') then return 'invalid_role'; end if;
  if char_length(v_email) not between 3 and 254 or v_email !~ '^[^[:space:]@<>]+@[^[:space:]@<>]+[.][^[:space:]@<>]+$' then
    return 'invalid_email';
  end if;
  if not exists (select 1 from public.organizations o where o.id = p_organization_id) then
    return 'organization_not_found';
  end if;
  select u.id into v_user from auth.users u where lower(u.email) = v_email limit 1;
  if v_user is null then return 'account_not_found'; end if;
  if exists (select 1 from public.platform_administrators a where a.user_id = v_user) then
    return 'administrator_target';
  end if;
  begin
    perform koinon_private.assign_membership(p_organization_id, v_user, p_role, p_active);
  exception when others then
    if sqlerrm = 'self-assignment is forbidden' then return 'self_assignment'; end if;
    -- Existe em auth.users, mas ainda não tem identidade ativa (nunca acessou o Salmo23).
    if sqlerrm = 'target user not found' then return 'account_not_activated'; end if;
    raise;
  end;
  return 'ok';
end$$;
revoke all on function koinon_private.assign_membership_by_email(uuid, text, text, boolean) from public, anon;
grant execute on function koinon_private.assign_membership_by_email(uuid, text, text, boolean) to authenticated;

create or replace function public.assign_organization_membership_by_email(
  p_organization_id uuid, p_email text, p_role text, p_active boolean default true)
returns text language sql security invoker set search_path = '' as $$
  select koinon_private.assign_membership_by_email(p_organization_id, p_email, p_role, p_active)$$;
revoke all on function public.assign_organization_membership_by_email(uuid, text, text, boolean) from public, anon;
grant execute on function public.assign_organization_membership_by_email(uuid, text, text, boolean) to authenticated;
