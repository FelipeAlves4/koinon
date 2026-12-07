-- Disposable local Supabase only. IDs and signing keys arrive as psql variables.
insert into public.organizations(id,name,status) values
 ('11111111-1111-4111-8111-111111111111','Comunidade Alfa Sintética','active'),
 ('22222222-2222-4222-8222-222222222222','Comunidade Beta Sintética','active');
insert into public.organization_memberships(organization_id,user_id,role,active) values
 ('11111111-1111-4111-8111-111111111111',:'manager_a','gestor',true),
 ('22222222-2222-4222-8222-222222222222',:'manager_a','gestor',true),
 ('22222222-2222-4222-8222-222222222222',:'manager_b','gestor',true),
 ('11111111-1111-4111-8111-111111111111',:'collaborator','colaborador',true);
insert into public.platform_administrators(user_id,active) values(:'platform_admin',true);
insert into public.congregations(id,organization_id,name) values
 ('31111111-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111','Alfa Centro'),
 ('32222222-2222-4222-8222-222222222222','22222222-2222-4222-8222-222222222222','Beta Centro');
insert into public.people(id,organization_id,congregation_id,name,status) values
 ('41111111-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111',
  '31111111-1111-4111-8111-111111111111','Visitante Alfa Um','visitante'),
 ('41111111-1111-4111-8111-111111111112','11111111-1111-4111-8111-111111111111',
  '31111111-1111-4111-8111-111111111111','Visitante Alfa Dois','visitante'),
 ('42222222-2222-4222-8222-222222222222','22222222-2222-4222-8222-222222222222',
  '32222222-2222-4222-8222-222222222222','Visitante Beta Um','visitante');
insert into public.people(organization_id,congregation_id,name,status)
select '22222222-2222-4222-8222-222222222222',
       '32222222-2222-4222-8222-222222222222',
       'Membro Beta ' || lpad(number::text,2,'0'),'membro'
from generate_series(1,12) as number;
insert into public.journeys(organization_id,person_id,stage,due_date) values
 ('11111111-1111-4111-8111-111111111111','41111111-1111-4111-8111-111111111111',
  'contato-pendente',current_date-1),
 ('22222222-2222-4222-8222-222222222222','42222222-2222-4222-8222-222222222222',
  'contato-pendente',current_date-1);
insert into public.care_tasks(organization_id,person_id,created_by,assigned_user_id,title,priority,status,due_date) values
 ('11111111-1111-4111-8111-111111111111','41111111-1111-4111-8111-111111111111',
  :'manager_a',:'manager_a','Acompanhamento sintético Alfa','alta','pendente',current_date-2),
 ('22222222-2222-4222-8222-222222222222','42222222-2222-4222-8222-222222222222',
  :'manager_b',:'manager_b','Acompanhamento sintético Beta','media','pendente',current_date-2);
insert into koinon_private.connect_ai_signing_keys(singleton,secret)
 values(true,:'memory_secret');
insert into koinon_private.ai_telemetry_signing_keys(singleton,secret)
 values(true,:'telemetry_secret');
