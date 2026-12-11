-- LEGAL 01C · inventário em tempo de execução das funções expostas e matriz de papéis do portão de aceite.
-- Dados sintéticos; transação revertida. Roda depois de legal_01.sql, com os usuários do seed de e2e.
begin;
select set_config('px.manager_a', :'manager_a', false);
select set_config('px.manager_b', :'manager_b', false);
select set_config('px.collaborator', :'collaborator', false);
select set_config('px.platform_admin', :'platform_admin', false);

create function pg_temp.become(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', current_setting('px.' || p_user), 'role', 'authenticated',
    'iss', 'http://127.0.0.1:54321/auth/v1', 'aud', 'authenticated')::text, true);
$$;
create function pg_temp.become_external() returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', 'legal01c-external-subject', 'role', 'authenticated',
    'iss', 'https://securetoken.google.com/legal01c-test', 'aud', 'legal01c-test',
    'auth_time', extract(epoch from now())::bigint)::text, true);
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
grant execute on function pg_temp.become(text), pg_temp.become_external(), pg_temp.assert(boolean, text), pg_temp.expect_error(text, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- A. Inventário: toda função SECURITY DEFINER executável por anon ou authenticated precisa
--    (1) chamar um helper de autorização/portão, direta ou indiretamente, ou (2) estar na lista de exceções.
--    Chamadas indiretas: ponto fixo sobre o texto das funções (um wrapper que só delega a uma função
--    protegida herda a proteção). Funções SECURITY INVOKER rodam com os direitos de quem chama (RLS vale).
-- ---------------------------------------------------------------------------------------------
create temporary table inv_fn on commit drop as
select p.oid, n.nspname as sch, p.proname as name, p.prosecdef as secdef, p.prosrc as src,
       (has_function_privilege('anon', p.oid, 'EXECUTE') and has_schema_privilege('anon', n.oid, 'USAGE')) as anon_x,
       (has_function_privilege('authenticated', p.oid, 'EXECUTE') and has_schema_privilege('authenticated', n.oid, 'USAGE')) as auth_x,
       p.prosrc ~* '(assert_[a-z_]+|has_active_membership|is_active_organization|is_platform_administrator|is_non_anonymous|legal_gate_ok|connect_assert_manager)' as gated
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname in ('public', 'koinon_private', 'koinon_forms', 'koinon_whatsapp') and p.prokind = 'f'
   -- Função de gatilho não pode ser chamada diretamente (RPC nem SQL).
   and p.prorettype <> 'pg_catalog.trigger'::regtype;

do $$
declare n integer;
begin
  loop
    update inv_fn f set gated = true
     where not f.gated and exists (select 1 from inv_fn g where g.gated and g.oid <> f.oid and position(g.name || '(' in f.src) > 0);
    get diagnostics n = row_count;
    exit when n = 0;
  end loop;
end$$;

do $$
declare
  -- (Exposição efetiva = EXECUTE na função E USAGE no schema.)
  -- Exceções necessárias ao aceite, à identidade e aos direitos do titular: não podem depender do aceite.
  exempt_fns constant text[] := array[
    'public.current_identity_id', 'koinon_private.current_identity_id',
    'public.legal_pending_documents', 'public.accept_legal_document',
    'public.submit_data_subject_request', 'public.cancel_data_subject_request', 'public.my_request_organizations',
    -- Puras, sem acesso a dados.
    'koinon_private.is_valid_contact_phone', 'koinon_private.connect_normalize_phone',
    -- Helper do portão, só para authenticated (a política restritiva de connect_messages o avalia como o próprio usuário):
    -- devolve um booleano sobre o aceite de quem chama, sem dado de terceiros.
    'koinon_private.legal_gate_ok',
    -- Caminho de sistema do WhatsApp Cloud (webhook/worker, sem usuário): autoriza pelo hash do token de ingresso da
    -- integração, não por sessão. Executáveis só por anon, nunca por authenticated; o schema privado não é exposto por RPC.
    'koinon_private.connect_whatsapp_record_send', 'koinon_private.connect_whatsapp_delivery_status',
    -- Aceite de convite (COMMERCIAL LAUNCH 01): vincula a própria conta à igreja antes do aceite jurídico (o vínculo não concede
    -- dado algum; o acesso continua atrás do portão). Autoriza por token de uso único + e-mail confirmado igual ao do convite.
    'koinon_private.accept_invite',
    -- Prévia pública de convite de membro: slug aleatório de 22 caracteres; retorna apenas nome da igreja
    -- e validade quando o convite está ativo. Não concede vínculo nem acesso operacional.
    'public.member_invite_preview'];
  v_bad text; v_total integer; v_gated integer; v_exc integer; v_invoker integer;
begin
  select count(*) filter (where anon_x or auth_x),
         count(*) filter (where (anon_x or auth_x) and secdef and gated),
         count(*) filter (where (anon_x or auth_x) and sch || '.' || name = any (exempt_fns)),
         count(*) filter (where (anon_x or auth_x) and not secdef)
    into v_total, v_gated, v_exc, v_invoker from inv_fn;
  raise notice 'LEGAL 01C inventory: % exposed (anon/authenticated); % SECURITY DEFINER gated (direct or indirect); % exempt_fns; % SECURITY INVOKER', v_total, v_gated, v_exc, v_invoker;
  -- Só o schema `public` é alcançável por RPC (PostgREST expõe apenas `public`: PGRST_DB_SCHEMAS). Nos schemas privados,
  -- a função só roda por SQL direto de um papel de serviço: a lista vai ao log para revisão, sem reprovar.
  select string_agg(sch || '.' || name, ', ' order by sch, name) into v_bad
    from inv_fn where secdef and (anon_x or auth_x) and not gated and sch <> 'public' and sch || '.' || name <> all (exempt_fns);
  raise notice 'LEGAL 01C review (private schemas, not reachable by RPC): %', coalesce(v_bad, '(none)');
  select string_agg(sch || '.' || name || case when anon_x then ' [anon]' else '' end, ', ' order by sch, name) into v_bad
    from inv_fn
   where secdef and (anon_x or auth_x) and not gated and sch = 'public' and sch || '.' || name <> all (exempt_fns);
  if v_bad is not null then
    raise exception 'ungated SECURITY DEFINER functions in public executable by anon/authenticated: %', v_bad;
  end if;
  -- As exceções existem de fato (um nome errado deixaria uma função sem classificação).
  if (select count(*) from unnest(exempt_fns) e where exists (select 1 from inv_fn where sch || '.' || name = e)) <> cardinality(exempt_fns) then
    raise exception 'exception list names a function that does not exist';
  end if;
  -- Nenhuma função privada de autorização (assert_*) é executável por anon.
  if exists (select 1 from inv_fn where name like 'assert\_%' and anon_x) then raise exception 'assert_* executable by anon'; end if;
  -- anon nunca executa função de dados SECURITY DEFINER do schema de aceite/pedidos.
  if exists (select 1 from inv_fn where anon_x and secdef and sch = 'public'
              and name in ('accept_legal_document', 'legal_pending_documents', 'submit_data_subject_request',
                           'cancel_data_subject_request', 'my_request_organizations', 'platform_update_data_subject_request')) then
    raise exception 'legal functions executable by anon';
  end if;
end$$;

-- A.2 Permissões efetivas das funções sinalizadas para revisão (evidência, sem alterar nenhuma função).
do $$
begin
  -- Caminho de sistema do WhatsApp: executável por anon (worker com a chave pública + token de ingresso), nunca por authenticated.
  perform pg_temp.assert(has_function_privilege('anon', 'koinon_private.connect_whatsapp_record_send(uuid,text,boolean,text,text)', 'EXECUTE'), 'record_send is the anon service path');
  perform pg_temp.assert(not has_function_privilege('authenticated', 'koinon_private.connect_whatsapp_record_send(uuid,text,boolean,text,text)', 'EXECUTE'), 'record_send not executable by authenticated');
  perform pg_temp.assert(not has_function_privilege('authenticated', 'koinon_private.connect_whatsapp_delivery_status(text,text,text)', 'EXECUTE'), 'delivery_status not executable by authenticated');
  -- Os wrappers públicos (a superfície do PostgREST) são SECURITY INVOKER; o corpo privado só é alcançável por SQL direto.
  perform pg_temp.assert((select bool_and(not prosecdef) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('connect_whatsapp_record_send', 'connect_whatsapp_delivery_status')), 'public wrappers are invoker');
  -- O portão: só authenticated, nunca anon.
  perform pg_temp.assert(has_function_privilege('authenticated', 'koinon_private.legal_gate_ok()', 'EXECUTE') and not has_function_privilege('anon', 'koinon_private.legal_gate_ok()', 'EXECUTE'), 'legal_gate_ok authenticated only');
  perform pg_temp.assert(not has_function_privilege('anon', 'public.legal_pending_documents()', 'EXECUTE') and not has_function_privilege('anon', 'public.accept_legal_document(text,text,text,text)', 'EXECUTE'), 'legal rpcs not for anon');
end$$;
grant execute on function pg_temp.assert(boolean, text), pg_temp.expect_error(text, text) to anon;
set local role anon;
do $$
begin
  -- Sem o token de ingresso da integração, nada é alterado e nada é revelado.
  perform pg_temp.assert(public.connect_whatsapp_delivery_status('legal01c-unknown', 'read', repeat('0', 64)) = false, 'unknown token changes nothing');
  perform pg_temp.expect_error($q$select public.connect_whatsapp_record_send(gen_random_uuid(), 'x', true, null, repeat('0', 64))$q$, 'outbox claim not found');
  perform pg_temp.expect_error($q$select public.connect_whatsapp_delivery_status('x', 'read', 'short')$q$, 'invalid delivery event');
  perform pg_temp.expect_error($q$select koinon_private.legal_gate_ok()$q$, 'permission denied');
  perform pg_temp.expect_error($q$select public.legal_pending_documents()$q$, 'permission denied');
end$$;
reset role;

-- ---------------------------------------------------------------------------------------------
-- B. Matriz de papéis: sem aceite, desatualizado e válido. Gestor, colaborador, administrador e identidade externa.
-- ---------------------------------------------------------------------------------------------
insert into public.legal_document_versions (document, version, content_hash, effective_at, material, acceptance_kind) values
  ('terms', '1.0.0', repeat('a', 64), now() - interval '2 days', true, 'terms_acceptance'),
  ('privacy', '1.0.0', repeat('b', 64), now() - interval '2 days', true, 'privacy_acknowledgement');

-- Identidade externa (Firebase) com vínculo em alpha. Não habilita Firebase: só linhas sintéticas nesta transação.
do $$
declare fb uuid := gen_random_uuid();
begin
  insert into koinon_private.identities(id) values (fb);
  insert into koinon_private.identity_issuers(provider, issuer, audience, enabled)
    values ('firebase', 'https://securetoken.google.com/legal01c-test', 'legal01c-test', false);
  update koinon_private.identity_issuers set enabled = true
   where provider = 'firebase' and issuer = 'https://securetoken.google.com/legal01c-test';
  insert into koinon_private.identity_links(provider, issuer, subject, identity_id, verified_at)
    values ('firebase', 'https://securetoken.google.com/legal01c-test', 'legal01c-external-subject', fb, now());
  insert into public.organization_memberships(organization_id, user_id, role, active)
    values ('11111111-1111-4111-8111-111111111111', fb, 'colaborador', true);
end$$;

set local role authenticated;
do $$
declare
  alpha constant uuid := '11111111-1111-4111-8111-111111111111';
  who text;
  template_sql constant text := 'select public.save_communication_template(null, %L, ''Modelo LEGAL 01C'', ''boas-vindas'', ''Olá, {primeiro_nome}! Bem-vindo à {igreja}.'', true)';
begin
  foreach who in array array['manager_a', 'collaborator', 'external'] loop
    if who = 'external' then perform pg_temp.become_external(); else perform pg_temp.become(who); end if;
    -- 1. Sem aceite: autorização, vínculo e dados fechados; documentos, aceite e direitos abertos.
    perform pg_temp.assert(not koinon_private.has_active_membership(alpha), who || ': gated without acceptance');
    perform pg_temp.assert((select count(*) from public.organization_memberships) = 0, who || ': membership hidden');
    perform pg_temp.assert((select count(*) from public.people) = 0, who || ': people hidden');
    perform pg_temp.assert((select count(*) from public.organizations) = 0, who || ': organizations hidden');
    perform pg_temp.assert((select count(*) from public.legal_pending_documents()) = 2, who || ': pending readable');
    perform pg_temp.assert((select count(*) from public.my_request_organizations()) >= 1, who || ': rights organizations readable');
    perform pg_temp.assert(koinon_private.current_identity_id() is not null, who || ': identity still resolves (logout/recovery/rights)');
    -- Tentativas de bypass (RPC pública protegida e escrita direta): negadas.
    if who = 'manager_a' then perform pg_temp.expect_error(format(template_sql, alpha), ''); end if;
    perform pg_temp.expect_error($q$insert into public.people (organization_id, congregation_id, name, status) values ('11111111-1111-4111-8111-111111111111', '31111111-1111-4111-8111-111111111111', 'Bypass', 'visitante')$q$, '');
    -- 2. Aceite válido abre o portão, só para quem aceitou e só nas organizações do vínculo.
    perform public.accept_legal_document('terms', '1.0.0', repeat('a', 64), 'first_access');
    perform pg_temp.assert(not koinon_private.has_active_membership(alpha), who || ': terms alone keep the gate closed (ciência separada)');
    perform public.accept_legal_document('privacy', '1.0.0', repeat('b', 64), 'first_access');
    perform pg_temp.assert(koinon_private.has_active_membership(alpha), who || ': open with valid acceptance');
    perform pg_temp.assert((select count(*) from public.organization_memberships) > 0, who || ': membership visible');
    perform pg_temp.assert(not koinon_private.has_active_membership('22222222-2222-4222-8222-222222222222') or who = 'manager_a', who || ': tenant isolation kept');
    if who = 'manager_a' then perform public.save_communication_template(null, alpha, 'Modelo LEGAL 01C', 'boas-vindas', 'Olá, {primeiro_nome}! Bem-vindo à {igreja}.', true); end if;
  end loop;

  -- Administrador da plataforma: fechado sem aceite, aberto com aceite; não ganha acesso de gestor a igrejas.
  perform pg_temp.become('platform_admin');
  perform pg_temp.assert(not koinon_private.is_platform_administrator(), 'admin gated without acceptance');
  perform pg_temp.assert((select count(*) from public.platform_administrators) = 0, 'admin row hidden without acceptance');
  perform pg_temp.expect_error('select koinon_private.assert_platform_administrator()', '');
  perform pg_temp.expect_error($q$select public.assign_organization_membership_by_email('11111111-1111-4111-8111-111111111111', 'legal01c@koinon.invalid', 'colaborador', true)$q$, '');
  perform public.accept_legal_document('terms', '1.0.0', repeat('a', 64), 'first_access');
  perform public.accept_legal_document('privacy', '1.0.0', repeat('b', 64), 'first_access');
  perform pg_temp.assert(koinon_private.is_platform_administrator(), 'admin open with valid acceptance');
  perform pg_temp.assert(not koinon_private.has_active_membership(alpha), 'admin still has no church membership');

  -- Outro usuário (manager_b, nunca aceitou) segue fechado: o aceite de terceiros não vale.
  perform pg_temp.become('manager_b');
  perform pg_temp.assert(not koinon_private.has_active_membership('22222222-2222-4222-8222-222222222222'), 'other user still gated');
end$$;
reset role;

-- Aceite desatualizado (mudança material): fecha de novo para todos os papéis; editorial não.
insert into public.legal_document_versions (document, version, content_hash, effective_at, material, acceptance_kind)
values ('terms', '1.0.1', repeat('c', 64), now() - interval '1 hour', false, 'terms_acceptance'),
       ('privacy', '2.0.0', repeat('d', 64), now() - interval '1 minute', true, 'privacy_acknowledgement');
set local role authenticated;
do $$
declare
  alpha constant uuid := '11111111-1111-4111-8111-111111111111';
  who text;
begin
  foreach who in array array['manager_a', 'collaborator', 'external', 'platform_admin'] loop
    if who = 'external' then perform pg_temp.become_external(); else perform pg_temp.become(who); end if;
    perform pg_temp.assert((select count(*) from public.legal_pending_documents()) = 1
                           and (select document from public.legal_pending_documents()) = 'privacy', who || ': only the materially changed document is pending');
    if who = 'platform_admin' then
      perform pg_temp.assert(not koinon_private.is_platform_administrator(), 'admin stale acceptance gated');
    else
      perform pg_temp.assert(not koinon_private.has_active_membership(alpha), who || ': stale acceptance gated');
      perform pg_temp.assert((select count(*) from public.my_request_organizations()) >= 1, who || ': rights stay open with stale acceptance');
    end if;
    perform public.accept_legal_document('privacy', '2.0.0', repeat('d', 64), 'reacceptance');
    perform pg_temp.assert(case when who = 'platform_admin' then koinon_private.is_platform_administrator() else koinon_private.has_active_membership(alpha) end, who || ': reopened after reacceptance');
  end loop;
end$$;
reset role;
rollback;
