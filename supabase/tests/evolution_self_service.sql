-- Termo de risco do Evolution libera a organização sem prazo; só o gestor aceita e o
-- operador ainda bloqueia. Tudo desfeito ao final.
begin;
grant koinon_whatsapp_gateway to current_user;
select set_config('wa.manager_b', :'manager_b', false);
select set_config('wa.collaborator', :'collaborator', false);

create function pg_temp.become(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object(
    'sub', current_setting('wa.' || p_user), 'role', 'authenticated',
    'iss', 'http://127.0.0.1:54321/auth/v1', 'aud', 'authenticated')::text, true);
$$;
create function pg_temp.expect_error(p_sql text, p_message text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if position(p_message in sqlerrm) = 0 then
      raise exception 'unexpected error for %: %', p_sql, sqlerrm;
    end if;
    return;
  end;
  raise exception 'expected failure: %', p_sql;
end$$;
create function pg_temp.ensure(p_ok boolean, p_label text) returns void language plpgsql as $$
begin
  if p_ok is not true then raise exception 'check failed: %', p_label; end if;
end$$;
grant execute on all functions in schema pg_temp to authenticated, koinon_whatsapp_gateway;

delete from koinon_whatsapp.evolution_campaign_pilots;
delete from public.whatsapp_channels where provider = 'evolution';

set local role authenticated;
select pg_temp.become('collaborator');
select pg_temp.expect_error($q$select public.accept_evolution_terms(
  '22222222-2222-4222-8222-222222222222', '2026-12-24')$q$, 'active organization manager required');
select pg_temp.become('manager_b');
select pg_temp.expect_error($q$select public.accept_evolution_terms(
  '11111111-1111-4111-8111-111111111111', '2026-12-24')$q$, 'active organization manager required');
select pg_temp.expect_error($q$select public.accept_evolution_terms(
  '22222222-2222-4222-8222-222222222222', 'old')$q$, 'evolution terms version changed');
select pg_temp.ensure(not (public.evolution_terms_status(
  '22222222-2222-4222-8222-222222222222')->>'accepted')::boolean, 'not accepted yet');
reset role;

set local role koinon_whatsapp_gateway;
select pg_temp.expect_error($q$select koinon_whatsapp.channel_register(
  '22222222-2222-4222-8222-222222222222', 'evolution', 's23-evo-self')$q$,
  'Evolution pilot is not authorized');
reset role;

set local role authenticated;
select public.accept_evolution_terms('22222222-2222-4222-8222-222222222222', '2026-12-24');
select public.accept_evolution_terms('22222222-2222-4222-8222-222222222222', '2026-12-24');
select pg_temp.ensure((public.evolution_terms_status(
  '22222222-2222-4222-8222-222222222222')->>'accepted')::boolean, 'accepted');
reset role;

select pg_temp.ensure(koinon_private.evolution_campaign_pilot_enabled(
  '22222222-2222-4222-8222-222222222222'), 'enabled without expiry');
select pg_temp.ensure(not koinon_private.evolution_campaign_pilot_enabled(
  '11111111-1111-4111-8111-111111111111'), 'other tenant stays off');
set local role koinon_whatsapp_gateway;
select pg_temp.ensure(koinon_whatsapp.channel_register(
  '22222222-2222-4222-8222-222222222222', 'evolution', 's23-evo-self') is not null, 'register');
reset role;

-- Bloqueio do operador vence o aceite.
insert into koinon_whatsapp.evolution_campaign_pilots
  (organization_id, enabled, authorized_by, reason, valid_until)
values ('22222222-2222-4222-8222-222222222222', false, 'isolated CI fixture',
        'Synthetic operator block.', now() + interval '1 hour');
select pg_temp.ensure(not koinon_private.evolution_campaign_pilot_enabled(
  '22222222-2222-4222-8222-222222222222'), 'operator block');
rollback;
