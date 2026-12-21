# Arquitetura da demonstração

> Este documento descreve a demonstração legada em LocalStorage. A arquitetura atual de produção e o módulo financeiro ficam em [architecture/README.md](architecture/README.md) e [product/financial-module-mvp.md](product/financial-module-mvp.md). O financeiro usa Supabase com RLS, permissões próprias, RPCs auditadas e projeção publicada separada para membros; não usa `DemoProvider` como fonte de dados ou autorização.

O Next.js App Router renderiza o site e hospeda os quatro ambientes. As telas de demonstração são componentes cliente. `DemoProvider` expõe dados, organização ativa e mutações; `LocalDemoRepository` é o único acesso ao LocalStorage. Regras puras em `domain/logic.ts` validam escopo e alteram registros imutavelmente.

## Relações e integridade

`organizations` 1:N `congregations`, `people`, `events`, `ministries`, `groups`, `tasks` e demais registros. Todo registro operacional possui `orgId`. `people` N:1 `congregations`. `visits`, `contacts`, `journeys`, `registrations` e `attendance` N:1 `people`. `journeys` 1:N `journey_history` e `tasks`. `events` 1:N `registrations` e `attendance`. `people` N:M `groups` e `ministries` na evolução de produção. Nesta demonstração, cada pessoa tem no máximo um `groupId` e um `ministryId`.

Na evolução PostgreSQL, adicionar `profiles` N:M `organizations` via `organization_memberships`; `families` 1:N `family_members`; `ministry_members` e `group_members` como tabelas de junção; `journey_stages` configuráveis por organização; `journey_records`, `communication_records`, `consent_records` e `audit_logs`. FKs compostas `(org_id, id)` e constraints de unicidade devem impedir referência cruzada entre organizações. `attendance` requer UNIQUE `(org_id,event_id,person_id)`; `journeys` ativas requerem unicidade por pessoa; `event_registrations` requerem UNIQUE equivalente. Índices por `org_id`, data e status suportam listas e indicadores.

## Dados locais

O seed é determinístico e contém 2 organizações, 4 congregações, 190 membros, 47 visitantes, 33 acompanhamentos, 40 tarefas, 21 eventos, 12 ministérios e 13 grupos. Indicadores são calculados das coleções filtradas pelo `orgId` e, quando aplicável, pela congregação. O isolamento é apenas de interface: LocalStorage pode ser lido e alterado por quem usa o navegador.

## Substituição futura

Introduzir repositórios por agregado (`PeopleRepository`, `JourneyRepository`, etc.) com métodos `list(orgId)`, `get(orgId,id)` e comandos com validação no servidor. O adaptador Supabase deve receber sessão autenticada, usar políticas RLS testadas e impedir que o cliente defina um `orgId` arbitrário. Não reutilizar este `DemoProvider` como fronteira de autorização.
