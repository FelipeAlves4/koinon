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

-- Only staff who records entries may resolve a contributor by name. Reports
-- still omit identities for treasurers; this RPC never returns finance data.
create function public.finance_contributor_options(p_organization_id uuid,p_query text)
returns table(id uuid,name text)
language plpgsql stable security definer set search_path='' as $$
begin
  if coalesce(koinon_private.finance_role(p_organization_id),'') not in ('administrador_financeiro','tesoureiro')
    or char_length(trim(coalesce(p_query,''))) not between 2 and 80 then
    raise exception 'finance contributor search denied';
  end if;
  return query select p.id,p.name from public.people p
    where p.organization_id=p_organization_id and p.status<>'arquivado'
      and position(lower(trim(p_query)) in lower(p.name))>0
    order by p.name,p.id limit 20;
end $$;
revoke all on function public.finance_contributor_options(uuid,text) from public,anon;
grant execute on function public.finance_contributor_options(uuid,text) to authenticated;
