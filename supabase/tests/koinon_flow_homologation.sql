-- Koinon Flow — roteiro transacional de homologação e rollback.
-- Execute somente após aplicar as migrations em homologação. Todos os IDs devem referenciar dados FICTÍCIOS.
begin;

-- Parâmetros psql esperados: org_a, org_b, manager_a_user_id, manager_b_user_id, congregation_a.
-- Autentique a sessão como gestor A antes das chamadas públicas.
-- select set_config('request.jwt.claim.sub', :'manager_a_user_id', true);

-- 1. Validação de templates: variáveis completas e autorizadas passam; as comentadas DEVEM falhar.
select public.save_communication_template(null, :'org_a', 'Modelo Flow Fictício', 'boas-vindas', 'Olá, {primeiro_nome}! {igreja} · {congregacao} · {data} {hora} {evento}', true) as template_a \gset
-- select public.save_communication_template(null, :'org_a', 'Variável inválida', 'boas-vindas', 'Olá, {telefone}', true);
-- select public.save_communication_template(null, :'org_a', 'Variável incompleta', 'boas-vindas', 'Olá, {primeiro_nome', true);

-- 2. A automação começa pausada. Ative-a somente depois de revisar o consentimento.
select public.save_flow_automation(null, :'org_a', 'Boas-vindas Flow Fictícia', 'novo_visitante', 'visitante', :'template_a', 'acolhimento', 0, null, null, false) as automation_a \gset
select active = false as starts_paused from public.communication_automations where id=:'automation_a' and organization_id=:'org_a';
select public.set_flow_automation_active(:'automation_a', :'org_a', true);

-- 3. Cadastre visitante fictício, registre consentimento e confira uma única mensagem agendada.
select public.save_person(null, :'org_a', 'Visitante Flow Fictício', 'visitante', :'congregation_a', '+5511999999999', null, null) as person_a \gset
select public.set_communication_consent(:'person_a', :'org_a', 'acolhimento', true);
select count(*) = 1 as exactly_one_scheduled from public.communication_outbox where organization_id=:'org_a' and person_id=:'person_a' and automation_id=:'automation_a';

-- 4. O processador simulado conclui uma única vez; uma segunda execução não duplica a mensagem.
select public.simulate_flow_messages(:'org_a', 20);
select public.simulate_flow_messages(:'org_a', 20);
select status, attempts, provider_message_id from public.communication_outbox where organization_id=:'org_a' and person_id=:'person_a';
select count(*) = 1 as idempotent_after_reprocess from public.communication_outbox where organization_id=:'org_a' and person_id=:'person_a' and automation_id=:'automation_a';

-- 5. Consentimento revogado bloqueia qualquer item ainda pendente antes da simulação.
select public.save_person(null, :'org_a', 'Visitante Flow Bloqueado', 'visitante', :'congregation_a', '+5511988888888', null, null) as person_b \gset
select public.set_communication_consent(:'person_b', :'org_a', 'acolhimento', true);
select public.set_communication_consent(:'person_b', :'org_a', 'acolhimento', false);
select status,last_error from public.communication_outbox where organization_id=:'org_a' and person_id=:'person_b' order by created_at;

-- 6. Estas chamadas DEVEM falhar, executadas individualmente como gestor A:
-- select public.set_flow_automation_active(:'automation_a', :'org_b', true); -- isolamento multiempresa
-- select public.cancel_flow_message((select id from public.communication_outbox where organization_id=:'org_a' limit 1), :'org_b'); -- outra igreja não altera fila
-- update public.organizations set status='suspended' where id=:'org_a'; select public.simulate_flow_messages(:'org_a', 20); -- igreja suspensa bloqueia processamento

-- 7. Auditoria e rollback: nada fictício persiste.
select action,details from public.communication_automation_audit_log where organization_id=:'org_a' and automation_id=:'automation_a' order by created_at;
select outcome,details from public.communication_delivery_attempts where organization_id=:'org_a' and outbox_id in (select id from public.communication_outbox where organization_id=:'org_a' and person_id in (:'person_a',:'person_b')) order by created_at;
rollback;
