-- AUTH-01B.3: lets a signed-in caller learn its own canonical identity with its
-- own token. Additive. Returns null for disabled issuers, unlinked subjects and
-- deactivated identities. No broker, no service_role, no new table access.
create function public.current_identity_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select koinon_private.current_identity_id();
$$;
revoke all on function public.current_identity_id() from public, anon, service_role;
grant execute on function public.current_identity_id() to authenticated;
