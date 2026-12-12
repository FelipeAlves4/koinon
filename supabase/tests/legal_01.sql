-- LEGAL 01 · aceite versionado e pedidos de titulares. Dados sintéticos; roda em banco descartável (rollback ao final).
begin;
select set_config('px.manager_a', :'manager_a', false);
select set_config('px.manager_b', :'manager_b', false);
select set_config('px.collaborator', :'collaborator', false);
select set_config('px.platform_admin', :'platform_admin', false);

create function pg_temp.become(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', current_setting('px.' || p_user), 'role', 'authenticated',
    'iss', 'http://127.0.0.1:54321/auth/v1', 'aud', 'authenticated')::text, true);
$$;
create function pg_temp.assert(p_ok boolean, p_message text) returns void language plpgsql as $$
begin if p_ok is not true then raise exception 'assertion failed: %', p_message; end if; end$$;
create function pg_temp.expect_error(p_sql text, p_message text) returns void language plpgsql as $$
begin
  begin execute p_sql;
  exception when others then
    if position(p_message in sqlerrm) = 0 then raise exception 'unexpected error for %: %', p_sql, sqlerrm; end if;
    return;
  end;
  raise exception 'expected failure: %', p_sql;
end$$;
grant execute on function pg_temp.become(text), pg_temp.assert(boolean, text), pg_temp.expect_error(text, text) to authenticated;

-- Registro publicado pelo operador (aqui, o dono do banco). Sem linhas, nada é exigido.
insert into public.legal_document_versions (document, version, content_hash, effective_at, material, acceptance_kind) values
  ('terms', '1.0.0', repeat('a', 64), now() - interval '2 days', true, 'terms_acceptance'),
  ('privacy', '1.0.0', repeat('b', 64), now() - interval '2 days', true, 'privacy_acknowledgement'),
  ('terms', '9.0.0', repeat('c', 64), now() + interval '30 days', true, 'terms_acceptance');

set local role authenticated;
do $$
declare
  alpha constant uuid := '11111111-1111-4111-8111-111111111111';
  req uuid; other uuid; n integer;
begin
  perform pg_temp.become('manager_a');
  -- Versão futura (9.0.0) não vale; as vigentes estão pendentes.
  perform pg_temp.assert((select count(*) from public.legal_pending_documents()) = 2, 'two pending');
  perform pg_temp.assert((select version from public.legal_pending_documents() where document = 'terms') = '1.0.0', 'future version ignored');

  -- LEGAL 01B · sem aceite, o portão fecha a autorização operacional (RLS, helpers e RPCs) para todos os papéis.
  perform pg_temp.assert(not koinon_private.has_active_membership(alpha), 'manager gated without acceptance');
  perform pg_temp.assert((select count(*) from public.organization_memberships) = 0, 'own membership hidden: Flask/PostgREST see no membership');
  -- Operação pública protegida (os assert_* privados não são executáveis pelo papel authenticated).
  perform pg_temp.expect_error(format('select public.save_communication_template(null, %L, ''Modelo LEGAL 01'', ''boas-vindas'', ''Olá, {primeiro_nome}! Bem-vindo à {igreja}.'', true)', alpha), '');
  perform pg_temp.become('collaborator');
  perform pg_temp.assert(not koinon_private.has_active_membership(alpha), 'collaborator gated without acceptance');
  perform pg_temp.assert((select count(*) from public.people) = 0, 'no people rows without acceptance');
  -- Direitos do titular e documentos continuam acessíveis sem aceite.
  perform pg_temp.assert((select count(*) from public.my_request_organizations()) = 1, 'organizations for rights still listed');
  perform pg_temp.assert(public.submit_data_subject_request('access', 'church_link', alpha, null) is not null, 'rights request without acceptance');
  perform pg_temp.assert((select count(*) from public.legal_pending_documents()) = 2, 'pending documents readable');
  perform pg_temp.become('platform_admin');
  perform pg_temp.expect_error('select koinon_private.assert_platform_administrator()', '');
  perform pg_temp.become('manager_a');

  -- Hash errado, versão futura, versão inexistente, contexto inválido, documento sem aceite.
  perform pg_temp.expect_error($q$select public.accept_legal_document('terms','1.0.0',repeat('f',64),'first_access')$q$, 'content hash mismatch');
  perform pg_temp.expect_error($q$select public.accept_legal_document('terms','9.0.0',repeat('c',64),'first_access')$q$, 'document version not available');
  perform pg_temp.expect_error($q$select public.accept_legal_document('terms','2.0.0',repeat('a',64),'first_access')$q$, 'document version not available');
  perform pg_temp.expect_error($q$select public.accept_legal_document('terms','1.0.0',repeat('a',64),'outro')$q$, 'invalid context');

  -- O aceite é da própria sessão: não há parâmetro de usuário e a hora é a do servidor.
  perform public.accept_legal_document('terms', '1.0.0', repeat('a', 64), 'first_access');
  perform pg_temp.assert((select count(*) from public.legal_pending_documents()) = 1, 'privacy still pending: ciência separada');
  perform pg_temp.assert((select document from public.legal_pending_documents()) = 'privacy', 'only privacy left');
  perform public.accept_legal_document('privacy', '1.0.0', repeat('b', 64), 'first_access');
  perform public.accept_legal_document('privacy', '1.0.0', repeat('b', 64), 'first_access'); -- idempotente
  perform pg_temp.assert((select count(*) from public.legal_pending_documents()) = 0, 'nothing pending');
  perform pg_temp.assert((select count(*) from public.legal_acceptances) = 2, 'two rows, no duplicates');
  perform pg_temp.assert((select user_id from public.legal_acceptances limit 1) = current_setting('px.manager_a')::uuid, 'bound to the session user');
  perform pg_temp.assert((select bool_and(accepted_at <= now() and accepted_at > now() - interval '1 minute') from public.legal_acceptances), 'server timestamp');

  perform pg_temp.assert(koinon_private.has_active_membership(alpha), 'gate opens with valid acceptance');
  perform pg_temp.assert((select count(*) from public.organization_memberships) > 0, 'membership visible again');
  perform public.save_communication_template(null, alpha, 'Modelo LEGAL 01', 'boas-vindas', 'Olá, {primeiro_nome}! Bem-vindo à {igreja}.', true);
  perform pg_temp.become('collaborator');
  perform pg_temp.assert(not koinon_private.has_active_membership(alpha), 'acceptance of another user does not open the gate');
  perform pg_temp.become('manager_a');

  -- Escrita direta e adulteração são recusadas.
  perform pg_temp.expect_error($q$insert into public.legal_acceptances (user_id, document, version, content_hash, kind, context) values (gen_random_uuid(), 'terms', '1.0.0', repeat('a',64), 'terms_acceptance', 'first_access')$q$, 'permission denied');
  perform pg_temp.expect_error($q$update public.legal_acceptances set accepted_at = now()$q$, 'permission denied');
  perform pg_temp.expect_error($q$delete from public.legal_acceptances$q$, 'permission denied');
  perform pg_temp.expect_error($q$insert into public.legal_document_versions (document, version, content_hash, effective_at, acceptance_kind) values ('terms','1.0.1',repeat('d',64),now(),'terms_acceptance')$q$, 'permission denied');

  -- Isolamento: outro usuário não vê o aceite alheio e continua pendente.
  perform pg_temp.become('manager_b');
  perform pg_temp.assert((select count(*) from public.legal_acceptances) = 0, 'cannot read others acceptances');
  perform pg_temp.assert((select count(*) from public.legal_pending_documents()) = 2, 'other user still pending');

  -- Sem sessão identificada, nada é aceito.
  perform set_config('request.jwt.claims', '{}', true);
  perform pg_temp.expect_error($q$select public.accept_legal_document('terms','1.0.0',repeat('a',64),'first_access')$q$, '');

  -- Pedidos de titulares.
  perform pg_temp.become('manager_a');
  req := public.submit_data_subject_request('access', 'account', null, 'Quero uma cópia');
  perform pg_temp.assert((select status from public.data_subject_requests where id = req) = 'received', 'received');
  perform pg_temp.expect_error($q$select public.submit_data_subject_request('access','account',null,null)$q$, 'duplicate');
  perform pg_temp.expect_error($q$select public.submit_data_subject_request('access','account','11111111-1111-4111-8111-111111111111',null)$q$, 'invalid scope');
  perform pg_temp.expect_error($q$select public.submit_data_subject_request('deletion','church_link',null,null)$q$, 'organization not available');
  -- Só sobre igreja da qual participa.
  perform pg_temp.become('manager_b');
  perform pg_temp.expect_error(format('select public.submit_data_subject_request(%L,%L,%L,null)', 'deletion', 'organization_records', alpha), 'organization not available');
  perform pg_temp.become('manager_a');
  other := public.submit_data_subject_request('deletion', 'organization_records', alpha, null);
  perform pg_temp.assert(other is not null, 'own organization ok');
  perform pg_temp.expect_error($q$select public.submit_data_subject_request('apagar','account',null,null)$q$, 'violates check constraint');

  -- Ninguém vê nem cancela pedido alheio; administrador da plataforma vê.
  perform pg_temp.become('manager_b');
  perform pg_temp.assert((select count(*) from public.data_subject_requests) = 0, 'cannot read others requests');
  perform pg_temp.expect_error(format('select public.cancel_data_subject_request(%L)', req), 'request not available');
  perform pg_temp.expect_error(format('select public.platform_update_data_subject_request(%L,%L,%L)', req, 'in_review', null), '');
  -- O administrador da plataforma também precisa ter aceito: sem aceite não vê nem atende pedidos alheios.
  perform pg_temp.become('platform_admin');
  perform pg_temp.assert((select count(*) from public.data_subject_requests) = 0, 'admin without acceptance sees no requests');
  perform pg_temp.expect_error(format('select public.platform_update_data_subject_request(%L,%L,%L)', req, 'in_review', null), '');
  perform public.accept_legal_document('terms', '1.0.0', repeat('a', 64), 'first_access');
  perform public.accept_legal_document('privacy', '1.0.0', repeat('b', 64), 'first_access');
  perform pg_temp.assert((select count(*) from public.data_subject_requests) >= 2, 'platform sees all after accepting');
  perform public.platform_update_data_subject_request(req, 'in_review', null);
  perform pg_temp.expect_error(format('select public.platform_update_data_subject_request(%L,%L,%L)', req, 'completed', ''), 'resolution note required');
  perform public.platform_update_data_subject_request(req, 'completed', 'Cópia entregue pela conta.');
  perform pg_temp.assert((select resolved_at is not null from public.data_subject_requests where id = req), 'resolved');
  perform pg_temp.expect_error(format('select public.platform_update_data_subject_request(%L,%L,%L)', req, 'in_review', null), 'request not available');
  -- Eventos imutáveis e sem escrita direta.
  perform pg_temp.expect_error($q$update public.data_subject_request_events set to_status = 'completed'$q$, 'permission denied');

  -- O titular cancela o seu pedido aberto; o evento fica.
  perform pg_temp.become('manager_a');
  perform public.cancel_data_subject_request(other);
  perform pg_temp.assert((select status from public.data_subject_requests where id = other) = 'cancelled', 'cancelled');
  perform pg_temp.assert((select count(*) from public.data_subject_request_events where request_id = other) = 2, 'events kept');
  perform pg_temp.expect_error(format('select public.cancel_data_subject_request(%L)', other), 'request not available');

  -- Limite de pedidos abertos.
  perform public.submit_data_subject_request('correction', 'account', null, null);
  perform public.submit_data_subject_request('portability', 'account', null, null);
  perform public.submit_data_subject_request('blocking', 'account', null, null);
  perform public.submit_data_subject_request('sharing_information', 'account', null, null);
  perform public.submit_data_subject_request('confirmation', 'account', null, null);
  perform pg_temp.expect_error($q$select public.submit_data_subject_request('anonymization','account',null,null)$q$, 'too many open requests');
end$$;
reset role;

-- LEGAL 01B · aceite desatualizado. Mudança editorial (material=false) não reabre; mudança material reabre.
insert into public.legal_document_versions (document, version, content_hash, effective_at, material, acceptance_kind)
values ('terms', '1.0.1', repeat('e', 64), now() - interval '1 hour', false, 'terms_acceptance');
set local role authenticated;
do $$
declare alpha constant uuid := '11111111-1111-4111-8111-111111111111';
begin
  perform pg_temp.become('manager_a');
  perform pg_temp.assert(koinon_private.has_active_membership(alpha), 'editorial change keeps the gate open');
  perform pg_temp.assert((select count(*) from public.legal_pending_documents()) = 0, 'editorial change not pending');
end$$;
reset role;
insert into public.legal_document_versions (document, version, content_hash, effective_at, material, acceptance_kind)
values ('terms', '2.0.0', repeat('d', 64), now() - interval '1 minute', true, 'terms_acceptance');
set local role authenticated;
do $$
declare alpha constant uuid := '11111111-1111-4111-8111-111111111111';
begin
  perform pg_temp.become('manager_a');
  perform pg_temp.assert((select count(*) from public.legal_pending_documents()) = 1, 'material change reopens terms only');
  perform pg_temp.assert(not koinon_private.has_active_membership(alpha), 'stale acceptance closes the gate');
  perform pg_temp.assert((select count(*) from public.organization_memberships) = 0, 'memberships hidden with stale acceptance');
  perform pg_temp.expect_error(format('select public.save_communication_template(null, %L, ''Modelo LEGAL 01'', ''boas-vindas'', ''Olá, {primeiro_nome}! Bem-vindo à {igreja}.'', true)', alpha), '');
  -- Direitos, aceite e documentos seguem acessíveis; aceitar a versão antiga continua recusado.
  perform pg_temp.expect_error($q$select public.accept_legal_document('terms','1.0.1',repeat('e',64),'reacceptance')$q$, 'document version superseded');
  perform pg_temp.become('manager_b');
  perform pg_temp.assert(public.submit_data_subject_request('access', 'account', null, null) is not null, 'rights request without any acceptance');
  perform pg_temp.become('manager_a');
  perform public.accept_legal_document('terms', '2.0.0', repeat('d', 64), 'reacceptance');
  perform pg_temp.assert(koinon_private.has_active_membership(alpha), 'gate reopens after reacceptance');
  -- Isolamento multi-tenant preservado: o aceite não dá acesso a outra organização.
  perform pg_temp.assert(not koinon_private.has_active_membership('99999999-9999-4999-8999-999999999999'), 'no access to unknown organization');
end$$;
reset role;
-- Como superusuário: a prova e o registro de versões são imutáveis mesmo para o dono; o vínculo pessoal pode ser removido (conta eliminada).
do $$
begin
  begin update public.legal_document_versions set material = false; raise exception 'expected immutable'; exception when others then if sqlerrm <> 'legal records are immutable' then raise; end if; end;
  begin delete from public.legal_acceptances; raise exception 'expected immutable'; exception when others then if sqlerrm <> 'legal records are immutable' then raise; end if; end;
  begin update public.legal_acceptances set accepted_at = now(); raise exception 'expected immutable'; exception when others then if sqlerrm <> 'legal records are immutable' then raise; end if; end;
  -- Mesmo efeito de ON DELETE SET NULL: só o vínculo pessoal some, a prova fica.
  update public.legal_acceptances set user_id = null where user_id = current_setting('px.manager_a')::uuid;
  if (select count(*) from public.legal_acceptances where user_id is null and content_hash in (repeat('a', 64), repeat('b', 64))) <> 2 then raise exception 'evidence kept without user link'; end if;
end$$;
rollback;
