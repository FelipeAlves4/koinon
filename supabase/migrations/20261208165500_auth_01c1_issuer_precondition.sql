-- AUTH-01C.1: runs just before the canonical authorization migration. From that
-- migration on, RLS resolves callers through identity_issuers, so an environment
-- with accounts but no Supabase issuer would lock every user out. Stop here
-- instead: authorization is still auth.uid() based at this point.
do $$
begin
  if exists (select 1 from auth.users)
     and not exists (
       select 1 from koinon_private.identity_issuers
       where provider = 'supabase' and enabled and audience = 'authenticated'
         and issuer ~ '^https?://[^[:space:]]+/auth/v1$') then
    raise exception 'AUTH-01C: configure the Supabase issuer before continuing'
      using hint = 'See docs/design/auth-01c1-preflight.md, step "Emissor Supabase".';
  end if;
end;
$$;
