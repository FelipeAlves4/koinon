-- A financial administrator may identify active staff before granting access.
-- Membership RLS otherwise exposes only the caller's own row.
create function public.finance_access_candidates(p_organization_id uuid)
returns table(identity_id uuid,email text,membership_role text,finance_role text,finance_active boolean)
language plpgsql stable security definer set search_path='' as $$
begin
  if koinon_private.finance_role(p_organization_id) is distinct from 'administrador_financeiro' then
    raise exception 'finance access denied';
  end if;
  return query select m.user_id,u.email::text,m.role,a.role,coalesce(a.active,false)
    from public.organization_memberships m join auth.users u on u.id=m.user_id
    left join public.finance_access a on (a.organization_id,a.identity_id)=(m.organization_id,m.user_id)
    where m.organization_id=p_organization_id and m.active
    order by lower(u.email),m.user_id;
end $$;
revoke all on function public.finance_access_candidates(uuid) from public,anon;
grant execute on function public.finance_access_candidates(uuid) to authenticated;
