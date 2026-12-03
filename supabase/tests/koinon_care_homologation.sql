-- Koinon Care — roteiro transacional de homologação.
-- Execute somente após aplicar a migration em um ambiente de homologação.
-- Substitua os UUIDs abaixo por usuários, organizações e congregações fictícios.
begin;

-- Identidades de teste: gestor A/B ativos, colaborador inativo e organizações A/B ativas.
-- Use a sessão autenticada do gestor A ao chamar as funções abaixo.
-- select set_config('request.jwt.claim.sub', :'manager_a_user_id', true);

-- 1. Crie pessoa visitante fictícia em A e inicie jornada. A segunda chamada deve reaproveitar a mesma jornada.
select public.save_person(null, :'org_a', 'Pessoa Care Fictícia', 'visitante', :'congregation_a', null, null, null) as person_a \gset
select public.start_care_journey(:'person_a', :'org_a', :'manager_a_user_id') as journey_a \gset
select public.start_care_journey(:'person_a', :'org_a', :'manager_a_user_id');
select count(*) = 1 as no_duplicate_journey from public.journeys where organization_id=:'org_a' and person_id=:'person_a';

-- 2. Mude etapa, atribua responsável da mesma organização e confirme o histórico auditável.
select public.move_care_journey(:'journey_a', :'org_a', 'contato-pendente', current_date + 2, :'manager_a_user_id');
select action, from_stage, to_stage from public.care_journey_history where organization_id=:'org_a' and journey_id=:'journey_a' order by created_at;

-- 3. Crie, conclua e cancele tarefas fictícias; crie outra e reagende-a.
select public.save_care_task(null, :'org_a', :'person_a', :'journey_a', 'Realizar primeiro contato', 'alta', current_date + 1, :'manager_a_user_id') as task_a \gset
select public.set_care_task_status(:'task_a', :'org_a', 'concluida', null);
select public.save_care_task(null, :'org_a', :'person_a', :'journey_a', 'Convidar para próximo culto', 'media', current_date + 3, :'manager_a_user_id') as task_b \gset
select public.set_care_task_status(:'task_b', :'org_a', 'cancelada', null);
select action from public.care_task_history where task_id in (:'task_a', :'task_b') order by created_at;

-- 4. Registre visita em congregação da própria organização.
select public.record_care_visit(:'person_a', :'org_a', :'congregation_a', current_date, 'Registro mínimo de homologação');
select visited_at, congregation_id from public.visits where organization_id=:'org_a' and person_id=:'person_a';

-- 5. As verificações abaixo DEVEM falhar (execute individualmente e confirme a exceção):
-- select public.record_care_visit(:'person_a', :'org_b', :'congregation_b', current_date, null); -- isolamento entre igrejas
-- select public.move_care_journey(:'journey_a', :'org_a', 'integracao', null, :'inactive_user_id'); -- vínculo inativo
-- update public.organizations set status='suspended' where id=:'org_a'; select public.start_care_journey(:'person_a', :'org_a', null); -- organização suspensa
-- select public.set_person_archived(:'person_a', :'org_a', true); select public.start_care_journey(:'person_a', :'org_a', null); -- pessoa arquivada

-- 6. Auditoria e rollback: nenhuma linha fictícia persiste.
select count(*) > 0 as journey_audited from public.care_journey_history where organization_id=:'org_a' and journey_id=:'journey_a';
select count(*) > 0 as tasks_audited from public.care_task_history where organization_id=:'org_a' and task_id in (:'task_a', :'task_b');
rollback;
