-- Local Supabase CLI only. Never apply this seed to hosted environments.
-- A hosted issuer must be configured explicitly after checking its exact URL.
insert into koinon_private.identity_issuers
  (provider, issuer, audience, enabled)
values ('supabase', 'http://127.0.0.1:54321/auth/v1', 'authenticated', true)
on conflict (provider, issuer) do update
  set audience = excluded.audience, enabled = excluded.enabled;
