-- COMMERCIAL LAUNCH 01 · contrato com Pix manual, ativação, convite seguro, vínculo e acompanhamento do WhatsApp oficial.
-- Dados sintéticos do seed de e2e; transação revertida.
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
create function pg_temp.hash(p_token text) returns text language sql as $$ select encode(sha256(convert_to(p_token, 'UTF8')), 'hex') $$;
grant execute on function pg_temp.become(text), pg_temp.assert(boolean, text), pg_temp.hash(text) to authenticated;

-- A confirmação de e-mail faz parte do contrato do aceite; o seed pode não a marcar.
update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now());

set local role authenticated;
do $$
declare
  beta constant uuid := '22222222-2222-4222-8222-222222222222';
  courtesy_org uuid;
  v_invite uuid;
begin
  -- Gestor não usa nenhuma operação comercial.
  perform pg_temp.become('manager_a');
  begin perform public.record_organization_contract(beta, 'professional', 10000, null); raise exception 'manager must not record contract';
  exception when others then if sqlerrm not like '%platform administrator required%' then raise; end if; end;
  begin perform public.create_organization_invite(beta, 'x@koinon.invalid', 'gestor', pg_temp.hash('t0'), 72); raise exception 'manager must not invite';
  exception when others then if sqlerrm not like '%platform administrator required%' then raise; end if; end;
  begin perform public.save_organization_whatsapp_setup(beta, 'collecting_data', false, false, false, false, null); raise exception 'manager must not edit setup';
  exception when others then if sqlerrm not like '%platform administrator required%' then raise; end if; end;
  begin perform public.grant_organization_complimentary_access(beta, 'Uso interno comercial autorizado.'); raise exception 'manager must not grant courtesy';
  exception when others then if sqlerrm not like '%platform administrator required%' then raise; end if; end;
  perform pg_temp.assert((select count(*) from public.organization_complimentary_access) = 0, 'manager reads no courtesy grants');
  perform pg_temp.assert((select count(*) from public.organization_contracts) = 0, 'manager reads no contracts');
  perform pg_temp.assert((select count(*) from public.organization_invites) = 0, 'manager reads no invites');

  -- Contrato, Pix manual e ativação.
  perform pg_temp.become('admin');
  perform pg_temp.assert(public.record_organization_contract(beta, 'bogus', null, null) = 'invalid_request', 'invalid plan');
  perform pg_temp.assert(public.record_organization_contract(beta, 'professional', -1, null) = 'invalid_amount', 'invalid amount');
  perform pg_temp.assert(public.record_organization_contract(beta, 'professional', 19900, 'combinado por WhatsApp') = 'ok', 'record contract');
  perform pg_temp.assert((select plan_code from public.organizations where id = beta) = 'professional', 'plan assigned to the church');
  begin perform public.change_organization_status(beta, 'active'); raise exception 'activation must need confirmed payment';
  exception when others then if sqlerrm not like '%payment not confirmed%' then raise; end if; end;
  perform pg_temp.assert(public.confirm_organization_payment(beta, '   ') = 'invalid_reference', 'blank reference refused');
  perform pg_temp.assert(public.confirm_organization_payment('99999999-9999-4999-8999-999999999999', 'E123') = 'contract_not_found', 'no contract');
  perform pg_temp.assert(public.confirm_organization_payment(beta, 'E2026-PIX-001') = 'ok', 'confirm payment');
  perform public.change_organization_status(beta, 'active');
  perform pg_temp.assert((select status from public.organizations where id = beta) = 'active', 'activated');
  perform public.change_organization_status(beta, 'suspended');
  perform pg_temp.assert((select status from public.organizations where id = beta) = 'suspended', 'suspended');
  -- Trocar o plano invalida a confirmação.
  perform pg_temp.assert(public.record_organization_contract(beta, 'premium', 49900, null) = 'ok', 'plan change');
  perform pg_temp.assert((select status from public.organization_contracts where organization_id = beta) = 'awaiting_payment', 'plan change resets confirmation');
  begin perform public.change_organization_status(beta, 'active'); raise exception 'reactivation after plan change must need payment';
  exception when others then if sqlerrm not like '%payment not confirmed%' then raise; end if; end;
  perform pg_temp.assert((select count(*) from public.platform_audit_log where action in ('commercial_contract_recorded','commercial_payment_confirmed')) >= 3, 'audited');

  -- Courtesy is a separate zero-value entitlement; it never fabricates Pix and remains global-admin only.
  courtesy_org := public.create_organization('Igreja de cortesia sintética', null, null, null, null, null, null, 'premium');
  perform pg_temp.assert(public.record_organization_contract(courtesy_org, 'premium', 0, 'Uso interno comercial autorizado.') = 'ok', 'record zero-value contract');
  perform pg_temp.assert(public.grant_organization_complimentary_access(courtesy_org, '   ') = 'invalid_request', 'courtesy requires a reason');
  perform pg_temp.assert(public.grant_organization_complimentary_access(beta, 'Uso interno comercial autorizado.') = 'zero_value_contract_required', 'nonzero contract cannot receive courtesy');
  begin perform public.change_organization_status(courtesy_org, 'active'); raise exception 'unpaid courtesy org must not activate';
  exception when others then if sqlerrm not like '%payment not confirmed%' then raise; end if; end;
  perform pg_temp.assert(public.grant_organization_complimentary_access(courtesy_org, 'Cortesia comercial para apresentações internas.') = 'ok', 'grant courtesy and activate atomically');
  perform pg_temp.assert((select status from public.organizations where id = courtesy_org) = 'active', 'courtesy activates organization');
  perform pg_temp.assert((select amount_cents = 0 and pix_reference is null and status = 'awaiting_payment' from public.organization_contracts where organization_id = courtesy_org), 'courtesy leaves Pix unrecorded');
  perform pg_temp.assert((select reason = 'Cortesia comercial para apresentações internas.' and revoked_at is null from public.organization_complimentary_access where organization_id = courtesy_org), 'courtesy reason recorded');
  perform pg_temp.assert((select count(*) from public.platform_audit_log where organization_id = courtesy_org and action = 'commercial_courtesy_granted') = 1, 'courtesy grant audited');

  perform pg_temp.become('manager_a');
  perform pg_temp.assert((select count(*) from public.organization_complimentary_access) = 0, 'manager cannot read courtesy record');
  begin perform public.revoke_organization_complimentary_access(courtesy_org, 'Tentativa de gestor.'); raise exception 'manager must not revoke courtesy';
  exception when others then if sqlerrm not like '%platform administrator required%' then raise; end if; end;
  begin insert into public.organization_complimentary_access(organization_id, reason, granted_by)
        values (courtesy_org, 'direct write test', current_setting('px.manager_a')::uuid);
        raise exception 'direct courtesy write must fail';
  exception when insufficient_privilege then null; end;

  perform pg_temp.become('admin');
  perform pg_temp.assert(public.revoke_organization_complimentary_access(courtesy_org, 'Encerramento da concessão interna.') = 'ok', 'revoke courtesy');
  perform pg_temp.assert((select status = 'suspended' from public.organizations where id = courtesy_org), 'revocation suspends unpaid organization');
  perform pg_temp.assert((select revoked_at is not null and revoked_reason = 'Encerramento da concessão interna.' from public.organization_complimentary_access where organization_id = courtesy_org), 'revocation reason recorded');
  begin perform public.change_organization_status(courtesy_org, 'active'); raise exception 'revoked courtesy cannot reactivate';
  exception when others then if sqlerrm not like '%payment not confirmed%' then raise; end if; end;
  perform pg_temp.assert((select count(*) from public.platform_audit_log where organization_id = courtesy_org and action = 'commercial_courtesy_revoked') = 1, 'courtesy revocation audited');

  -- Convite: validações.
  perform pg_temp.assert(public.create_organization_invite(beta, 'isto não é e-mail', 'gestor', pg_temp.hash('t1'), 72) = 'invalid_email', 'invite invalid email');
  perform pg_temp.assert(public.create_organization_invite(beta, 'colleague-alpha@koinon.invalid', 'dono', pg_temp.hash('t1'), 72) = 'invalid_role', 'invite invalid role');
  perform pg_temp.assert(public.create_organization_invite(beta, 'colleague-alpha@koinon.invalid', 'gestor', 'curto', 72) = 'invalid_request', 'invite invalid hash');
  perform pg_temp.assert(public.create_organization_invite(beta, 'admin@koinon.invalid', 'gestor', pg_temp.hash('t1'), 72) = 'administrator_target', 'invite to administrator refused');
  perform pg_temp.assert(public.create_organization_invite('99999999-9999-4999-8999-999999999999', 'colleague-alpha@koinon.invalid', 'gestor', pg_temp.hash('t1'), 72) = 'organization_not_found', 'invite unknown org');
  perform pg_temp.assert(public.create_organization_invite(beta, '  COLLEAGUE-ALPHA@koinon.invalid ', 'gestor', pg_temp.hash('t-ok'), 72) = 'ok', 'create invite');
  perform pg_temp.assert((select count(*) from public.organization_invites where email = 'colleague-alpha@koinon.invalid') = 1, 'email normalized');

  -- O token (hash) nunca é legível por uma sessão, nem pelo administrador.
  begin perform token_hash from public.organization_invites limit 1; raise exception 'token_hash must not be readable';
  exception when insufficient_privilege then null; end;
  -- Escrita direta negada.
  begin insert into public.organization_invites(organization_id, email, token_hash, expires_at, created_by)
        values (beta, 'a@koinon.invalid', pg_temp.hash('direct'), now() + interval '1 hour', current_setting('px.admin')::uuid);
        raise exception 'direct insert must fail';
  exception when insufficient_privilege then null; end;

  -- Aceite: outra conta, token errado e sessão anônima não vinculam nada.
  perform pg_temp.become('manager_a');
  perform pg_temp.assert(public.accept_organization_invite(pg_temp.hash('t-ok')) = 'invalid', 'token of another account refused');
  perform pg_temp.become('collaborator');
  perform pg_temp.assert(public.accept_organization_invite(pg_temp.hash('outro')) = 'invalid', 'unknown token refused');
  perform pg_temp.assert(public.accept_organization_invite('curto') = 'invalid', 'malformed token refused');
  -- E-mail não confirmado nunca vincula, mesmo com o token correto.
  reset role;
  update auth.users set email_confirmed_at = null where id = current_setting('px.collaborator')::uuid;
  set local role authenticated;
  perform pg_temp.assert(public.accept_organization_invite(pg_temp.hash('t-ok')) = 'invalid', 'unconfirmed e-mail refused');
  reset role;
  update auth.users set email_confirmed_at = now() where id = current_setting('px.collaborator')::uuid;
  set local role authenticated;
  perform pg_temp.assert(not exists (select 1 from public.organization_memberships where organization_id = beta and user_id = current_setting('px.collaborator')::uuid and role = 'gestor'), 'nothing linked yet');
  perform set_config('request.jwt.claims', '{"role":"authenticated","is_anonymous":true}', true);
  perform pg_temp.assert(public.accept_organization_invite(pg_temp.hash('t-ok')) = 'not_authenticated', 'anonymous refused');
  perform pg_temp.become('collaborator');
  perform pg_temp.assert(public.accept_organization_invite(pg_temp.hash('t-ok')) = 'ok', 'matching account accepts');
  -- A RLS só mostra o vínculo de uma igreja ATIVA (beta está suspensa aqui), então a prova do vínculo é feita como dono da tabela.
  reset role;
  perform pg_temp.assert((select role from public.organization_memberships where organization_id = beta and user_id = current_setting('px.collaborator')::uuid and active) = 'gestor', 'linked as manager');
  set local role authenticated;
  perform pg_temp.assert(public.accept_organization_invite(pg_temp.hash('t-ok')) = 'invalid', 'single use');

  -- Revogado e expirado não valem.
  perform pg_temp.become('admin');
  perform pg_temp.assert(public.create_organization_invite(beta, 'colleague-alpha@koinon.invalid', 'colaborador', pg_temp.hash('t-rev'), 72) = 'ok', 'second invite');
  select id into v_invite from public.organization_invites where email = 'colleague-alpha@koinon.invalid' and accepted_at is null and revoked_at is null;
  perform pg_temp.assert(public.revoke_organization_invite(v_invite) = 'ok', 'revoke');
  perform pg_temp.assert(public.revoke_organization_invite(v_invite) = 'invite_not_found', 'revoke twice');
  perform pg_temp.become('collaborator');
  perform pg_temp.assert(public.accept_organization_invite(pg_temp.hash('t-rev')) = 'invalid', 'revoked invite refused');
  perform pg_temp.become('admin');
  perform pg_temp.assert(public.create_organization_invite(beta, 'colleague-alpha@koinon.invalid', 'gestor', pg_temp.hash('t-old'), 1) = 'ok', 'short invite');
  perform pg_temp.assert(public.create_organization_invite(beta, 'colleague-alpha@koinon.invalid', 'gestor', pg_temp.hash('t-new'), 72) = 'ok', 'newer invite replaces the older');
  perform pg_temp.become('collaborator');
  perform pg_temp.assert(public.accept_organization_invite(pg_temp.hash('t-old')) = 'invalid', 'replaced invite refused');
end$$;

-- Expiração (relógio manipulado como dono, fora da sessão).
reset role;
update public.organization_invites set expires_at = now() - interval '1 minute' where token_hash = encode(sha256(convert_to('t-new', 'UTF8')), 'hex');
set local role authenticated;
do $$
begin
  perform pg_temp.become('collaborator');
  perform pg_temp.assert(public.accept_organization_invite(pg_temp.hash('t-new')) = 'invalid', 'expired invite refused');
end$$;

-- WhatsApp oficial assistido: só Meta Cloud; "conectado" exige o roteiro completo; sem credencial guardada.
do $$
declare beta constant uuid := '22222222-2222-4222-8222-222222222222';
begin
  perform pg_temp.become('admin');
  perform pg_temp.assert(public.save_organization_whatsapp_setup(beta, 'bogus', false, false, false, false, null) = 'invalid_request', 'invalid status');
  perform pg_temp.assert(public.save_organization_whatsapp_setup(beta, 'connected', true, true, false, true, null) = 'checklist_incomplete', 'connected needs the full checklist');
  perform pg_temp.assert(public.save_organization_whatsapp_setup(beta, 'waiting_meta', true, true, false, false, 'aguardando modelo') = 'ok', 'save progress');
  perform pg_temp.assert(public.save_organization_whatsapp_setup(beta, 'connected', true, true, true, true, null) = 'ok', 'connected with full checklist');
  perform pg_temp.assert((select provider from public.organization_whatsapp_setup where organization_id = beta) = 'cloud', 'provider is cloud');
  perform pg_temp.assert((select count(*) from public.organization_whatsapp_channel_status(beta)) >= 0, 'admin reads channel status');
  perform pg_temp.become('manager_a');
  perform pg_temp.assert((select count(*) from public.organization_whatsapp_setup) = 0, 'manager reads no setup');
  begin perform * from public.organization_whatsapp_channel_status(beta); raise exception 'manager must not read via admin status';
  exception when others then if sqlerrm not like '%platform administrator required%' then raise; end if; end;
end$$;
reset role;
do $$
begin
  begin update public.organization_whatsapp_setup set provider = 'evolution'; raise exception 'evolution must be refused';
  exception when check_violation then null; end;
  perform pg_temp.assert(not has_function_privilege('anon', 'public.accept_organization_invite(text)', 'EXECUTE'), 'anon cannot accept');
  perform pg_temp.assert(not has_function_privilege('anon', 'public.confirm_organization_payment(uuid,text)', 'EXECUTE'), 'anon cannot confirm');
  perform pg_temp.assert(not has_function_privilege('anon', 'public.grant_organization_complimentary_access(uuid,text)', 'EXECUTE'), 'anon cannot grant courtesy');
  perform pg_temp.assert(not has_function_privilege('anon', 'public.revoke_organization_complimentary_access(uuid,text)', 'EXECUTE'), 'anon cannot revoke courtesy');
  perform pg_temp.assert(not has_table_privilege('authenticated', 'public.organization_contracts', 'INSERT'), 'no direct contract writes');
  perform pg_temp.assert(not has_table_privilege('authenticated', 'public.organization_complimentary_access', 'INSERT'), 'no direct courtesy writes');
  perform pg_temp.assert(not has_table_privilege('authenticated', 'public.organization_complimentary_access', 'UPDATE'), 'no direct courtesy updates');
  perform pg_temp.assert(not has_table_privilege('authenticated', 'public.organization_complimentary_access', 'DELETE'), 'no direct courtesy deletes');
end$$;
rollback;
