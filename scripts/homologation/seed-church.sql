-- AUD-02 · rotina sintética de uma igreja, SOMENTE no banco descartável local.
-- Roda DEPOIS de supabase/tests/auth_e2e_seed.sql (organização Alfa, congregação "Alfa Centro",
-- 2 visitantes, 1 jornada legada e 1 tarefa). Só acrescenta; usa as mesmas tabelas e colunas do seed
-- do CI. Variáveis psql: manager_a, collaborator. Em transação única: se algo falhar, nada fica pela metade.
-- Nomes e telefones são fictícios; nenhuma mensagem é enviada (provedor Mock).
\set ON_ERROR_STOP on
begin;

insert into public.congregations(id, organization_id, name) values
  ('31111111-1111-4111-8111-111111111112', '11111111-1111-4111-8111-111111111111', 'Alfa Norte');

-- 36 pessoas: 24 membros, 9 visitantes novos, 3 arquivados, nas duas congregações.
with names(given_name, family_name) as (
  select * from unnest(
    array['Ana','Bruno','Carla','Daniel','Eduarda','Felipe','Gabriela','Henrique','Isabela','João','Karina','Lucas',
          'Mariana','Nathan','Olívia','Paulo','Quitéria','Rafael','Sofia','Tiago','Úrsula','Vitor','Wanda','Yago'],
    array['Almeida','Barros','Cardoso','Duarte','Esteves','Ferraz','Gomes','Holanda','Ibrahim','Junqueira','Lacerda','Macedo',
          'Nogueira','Oliveira','Pacheco','Queiroz','Ramos','Siqueira','Tavares','Uchoa','Vasconcelos','Werneck','Xavier','Zanetti'])
), numbered as (
  select row_number() over () as n, given_name, family_name from names
)
insert into public.people(organization_id, congregation_id, name, status, phone)
select '11111111-1111-4111-8111-111111111111',
       case when n % 3 = 0 then '31111111-1111-4111-8111-111111111112'::uuid else '31111111-1111-4111-8111-111111111111'::uuid end,
       given_name || ' ' || family_name,
       'membro',
       '+55119611' || lpad((1000 + n)::text, 4, '0')
from numbered;

with names(given_name, family_name) as (
  select * from unnest(
    array['Beatriz','Caio','Débora','Elias','Fernanda','Gustavo','Helena','Igor','Juliana'],
    array['Moraes','Neves','Prado','Rezende','Sampaio','Teixeira','Valadares','Wagner','Zambrano'])
), numbered as (
  select row_number() over () as n, given_name, family_name from names
)
insert into public.people(organization_id, congregation_id, name, status, phone)
select '11111111-1111-4111-8111-111111111111',
       case when n % 2 = 0 then '31111111-1111-4111-8111-111111111112'::uuid else '31111111-1111-4111-8111-111111111111'::uuid end,
       given_name || ' ' || family_name || ' (visitante)',
       'visitante',
       '+55119612' || lpad((2000 + n)::text, 4, '0')
from numbered;

insert into public.people(organization_id, congregation_id, name, status) values
  ('11111111-1111-4111-8111-111111111111', '31111111-1111-4111-8111-111111111111', 'Antônio Carvalho (arquivado)', 'arquivado'),
  ('11111111-1111-4111-8111-111111111111', '31111111-1111-4111-8111-111111111111', 'Benedita Lins (arquivada)', 'arquivado'),
  ('11111111-1111-4111-8111-111111111111', '31111111-1111-4111-8111-111111111112', 'Cláudio Moura (arquivado)', 'arquivado');

-- Jornada legada (etapas fixas) para 6 dos 9 visitantes novos, em todas as etapas, com prazos vencidos,
-- de hoje e futuros. Os 3 últimos ficam sem jornada: servem ao teste de inserção e de jornada personalizada.
-- O histórico segue o que a própria função de cuidado grava (journey_started e stage_changed).
with visitors as (
  select id, row_number() over (order by name) as n
  from public.people
  where organization_id = '11111111-1111-4111-8111-111111111111'
    and status = 'visitante' and name like '% (visitante)'
), inserted as (
  insert into public.journeys(organization_id, person_id, assigned_user_id, stage, due_date, created_by)
  select '11111111-1111-4111-8111-111111111111', id,
         case when n % 2 = 0 then :'manager_a'::uuid else :'collaborator'::uuid end,
         (array['primeira-visita','contato-pendente','contato-realizado','integracao','discipulado','integrado'])[(1 + (n % 6))::int],
         current_date + ((n % 5) - 2)::int,
         :'manager_a'::uuid
  from visitors
  where n <= 6
  returning id, person_id, stage
), started as (
  insert into public.care_journey_history(organization_id, journey_id, person_id, actor_user_id, action, to_stage)
  select '11111111-1111-4111-8111-111111111111', id, person_id, :'manager_a'::uuid, 'journey_started', 'primeira-visita'
  from inserted
  returning 1
)
insert into public.care_journey_history(organization_id, journey_id, person_id, actor_user_id, action, from_stage, to_stage)
select '11111111-1111-4111-8111-111111111111', id, person_id, :'manager_a'::uuid, 'stage_changed', 'primeira-visita', stage
from inserted
where stage <> 'primeira-visita';

-- Tarefas pastorais variadas (prioridades, situações e prazos), com o histórico de criação e de conclusão.
with targets as (
  select id, row_number() over (order by name) as n
  from public.people
  where organization_id = '11111111-1111-4111-8111-111111111111' and status in ('membro', 'visitante')
), inserted as (
  insert into public.care_tasks(organization_id, person_id, created_by, assigned_user_id, title, priority, status, due_date, completed_at, cancelled_at)
  select '11111111-1111-4111-8111-111111111111', id, :'manager_a'::uuid,
         case when n % 3 = 0 then :'collaborator'::uuid else :'manager_a'::uuid end,
         (array['Ligar para saber como a família está','Visita pastoral na casa','Convidar para o pequeno grupo','Enviar a programação do mês',
                'Acompanhar após o culto de domingo','Oferecer ajuda com transporte'])[(1 + (n % 6))::int],
         (array['alta','media','baixa'])[(1 + (n % 3))::int],
         case when n % 7 = 0 then 'concluida' when n % 11 = 0 then 'cancelada' else 'pendente' end,
         current_date + ((n % 9) - 4)::int,
         case when n % 7 = 0 then now() - interval '1 day' end,
         case when n % 11 = 0 and n % 7 <> 0 then now() - interval '2 days' end
  from targets
  where n % 2 = 1 and n <= 30
  returning id, status
), created as (
  insert into public.care_task_history(organization_id, task_id, actor_user_id, action)
  select '11111111-1111-4111-8111-111111111111', id, :'manager_a'::uuid, 'task_created'
  from inserted
  returning 1
)
insert into public.care_task_history(organization_id, task_id, actor_user_id, action)
select '11111111-1111-4111-8111-111111111111', id, :'manager_a'::uuid,
       case status when 'concluida' then 'task_completed' else 'task_cancelled' end
from inserted
where status in ('concluida', 'cancelada');

commit;
