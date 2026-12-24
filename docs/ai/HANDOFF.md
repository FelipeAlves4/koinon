# Handoff entre agentes

## 2026-12-24 · Canal comercial: botões levam ao WhatsApp (branch `feat/sales-contact`, de `origin/main` `e19239c`; PR #58; merge autorizado pelo usuário; sem deploy)

- Venda é assistida (conversa, reunião, contrato): sem checkout nem preços na página, por decisão do usuário.
- `BRAND.contactUrl` (`src/lib/brand.ts`) usa o WhatsApp comercial informado pelo usuário. Usado no topo e no fim de `/igrejas` e em `/cadastro`. `NEXT_PUBLIC_SALMO23_CONTACT_URL` deixou de existir (o build de produção nunca a recebia e o botão levava à demonstração).
- Verificado: `tests/access-central.spec.ts` 11/11, `tsc`, ESLint dos arquivos, navegador a 375 px; `npm test` 413 passaram, só `connect-ai.integration` falha (precisa do servidor Flask).
- PR #57 (importação por planilha) revisado em leitura e juntado à `main`. Antes de publicar o app, aplicar `20261231120000_people_import.sql`; confirmar também se as migrations financeiras `20261230*` estão em produção (o último registro vai até `20261229150000`).
- Operação pendente: pilotos Evolution vencem em 2026-12-29; correção do healthcheck do worker (PR #55) sem registro de publicação.

## 2026-12-23 · Financeiro: lançamento em janela, visual novo e troca de abas mais rápida (branch `design/finance-polish`, sobre `main` `e19239c`; sem merge, deploy, migration ou flag)

- Telas do financeiro redesenhadas com a skill `unslop` (marca e tokens existentes): resumo com cartão de resultado e gráfico mensal, histórico agrupado por dia, categorias em Entradas/Despesas, prévia do Pix. "Receita" virou "Entrada" na interface (o valor no banco e no CSV continua `receita`).
- "Novo lançamento", correção/anulação, categoria e exportação abrem em janela. Ações de lançamento e categoria agora devolvem resultado (a janela não perde o que foi digitado) em vez de redirecionar. Busca de contribuinte virou server action.
- Lentidão: as páginas do financeiro deixaram de chamar `getAreaContext` (cerca de 11 consultas não usadas), `getFinanceAccess` tem `cache`, consultas em paralelo, abas no layout com `loading.tsx`, filtros com `next/form`, data padrão no fuso de São Paulo. Ganho **não medido**.
- Rodou: `typecheck`, ESLint, `npm run build`, Vitest 413 passaram (1 arquivo, `connect-ai.integration`, falha por o Flask sintético não subir nesta máquina), conferência visual em `/visual-test/financeiro` (dados fictícios; desktop e 375 px).
- **Não rodou**: `tests/finance-mvp-auth.spec.ts` (atualizado para a interface nova) exige stack Supabase descartável; rodar no CI. Nenhuma gravação real foi exercitada pela interface nova.
- "Forma de pagamento (Pix)" não existe no banco; se for pedida, exige migration.

## 2026-12-23 · Importação de pessoas por planilha (branch `feat/people-import`, PR #57 mergeado na `main`; migração não aplicada por este agente)

- Desenho: `docs/superpowers/specs/2026-12-23-people-import-design.md`. Plano: `docs/superpowers/plans/2026-12-23-people-import.md`. Código das 5 tarefas implementado e revisado por um revisor independente.
- Decisão do usuário: autorização de WhatsApp vem marcada para todos (risco informado e aceito). Importado não dispara "novo membro/visitante".
- Migration `20261231120000_people_import.sql` NÃO aplicada em lugar nenhum. `supabase/tests/people_import.sql` nunca rodou (sem Docker local); a prova é o CI descartável.
- Ordem de publicação: aplicar a migration antes do app. Sem ela o perfil abre sem a data de nascimento, mas a importação sempre falha.
- Verificado localmente: typecheck, lint, Vitest (só `connect-ai.integration` falha, servidor Flask não sobe aqui), build e conferência da janela no navegador com dados sintéticos.
- CI do PR #57: o SQL de importação passou. `finance-mvp-auth` falhou por teste intermitente já existente na `main` (membro redirecionado de `/area` para `/comunidade`); o teste agora aceita o destino final.
- Política de Privacidade (minuta 0.1.0, sem vigência) descreve a importação e a autorização declarada pelo gestor; inventário e pendências jurídicas (2.10) atualizados. A validade dessa autorização como consentimento depende do jurídico.
- Pendências: menores adiados da revisão (datas com 2 dígitos ou traço, telefone sem DDD, CSV de recusadas sem as colunas originais, título vazio de .xlsx aparece como "null", erro lançado pelo servidor aparece em inglês, tempo de 2.000 linhas sem índice nem teste, `when others` genérico, 8/9 dígitos não contam como repetida, `denied()` do teste SQL aceita qualquer erro).

## 2026-12-22 · Worker geral: processos zumbis do healthcheck (branch `fix/worker-zombie-reaping`; sem deploy)

- Causa: quando o healthcheck estoura o tempo, o Docker mata só o shell; o `celery inspect` é adotado pelo PID 1 (master do Celery), que não recolhe processos que não criou. Os zumbis esgotam o limite de PIDs.
- Correção em `docker-compose.production.yml` e no overlay de campanhas: `init: true`, `timeout` interno menor que o do Docker e `-d` para consultar só o próprio nó. Nenhuma mudança no código Celery.
- Teste com Docker real no job `infrastructure`: `scripts/deploy/tests/test-worker-healthcheck.sh` (inclui controle negativo). Sem Docker na máquina local: só `bash -n` e parse YAML; a prova é o CI.
- Recriar o worker em produção exige autorização separada.

## 2026-12-22 · auditoria responsiva financeira (PR #54)

- Revisão visual sintética ampliada para Resumo, Lançamentos, Categorias, Contribuições e Acessos nos viewports 390×844 e 1280×844. Cada rota gera capturas de viewport e página longa; mobile também gera captura após rolar até o fim para distinguir sobreposição real da composição full-page. A prova compara o último conteúdo com a navegação inferior fixa.
- Removido `overflow-x: clip` que podia esconder conteúdo. Cards, formulários, campos e botões agora podem encolher/quebrar texto; a navegação financeira mostra rolagem horizontal acessível por foco; tabelas mantêm todas as colunas em regiões roláveis, nomeadas e focáveis. Teste verifica cabeçalho da última coluna após rolagem e bounds dos controles em 390 px.
- Capturas são somente no tema claro disponível; tema escuro não está implementado nem validado. Fixture usa igreja, equipe, Pix e movimentações fictícias. CI descartável Supabase/Playwright é o ambiente de validação; não use banco real.
- A terceira execução validou as 30 capturas sintéticas e todas as medidas responsivas; falhou somente no `waitForURL` do redirecionamento de acesso negado ao console de plataforma (`ERR_ABORTED` por navegação interrompida). A prova de negação agora espera `domcontentloaded` e verifica por polling que o membro termina em `/area`. As capturas normais também voltam ao topo antes de salvar. A última análise visual mostrou tabelas corretamente roláveis, mas adicionamos uma orientação breve para deslizar; o teste cobre acesso à última aba, dica e última coluna.
- Antes de declarar concluído, rodar `npm run typecheck`, lint focado e o workflow Koinon CI no head atual; inspecionar o artefato `phase03b3-synthetic-screenshots`. Se algum teste do bottom bar apontar obstrução em viewport normal, ajustar o espaçamento e repetir. Sem merge, deploy ou alterações Evolution.

## 2026-12-21 · FIN-C/D/E: interfaces e integração (branches `codex/finance-c-manager`, `codex/finance-d-member`, `codex/finance-e-review`)

- PRs empilhados sobre FIN-B, sem merge, deploy ou migração em banco hospedado. FIN-C implementa dashboard, histórico, categorias, correções/anulações, exportação CSV, Pix e permissões. FIN-D implementa Contribuições do membro exclusivamente via `member_contribution_info` com cópia da chave publicada. FIN-E adiciona o fluxo Playwright autenticado, a RPC `finance_access_candidates` (identificação de equipe ativa somente para administrador financeiro) e revisão documental.
- Autorização financeira continua separada de `organization_memberships`; gestor sem concessão não lê dados e só vê ativação se o módulo ainda não foi ativado. Somente administrador financeiro publica Pix ou exporta dados nominais com finalidade auditada. Tesoureiro exporta sem identificação. Leitor consulta sem mutação. Membro não recebe dados internos.
- Revisão de segurança posterior: `finance_entries` concede leitura apenas de colunas sem o vínculo `contributor_person_id`; a identificação para registro usa `finance_contributor_options` sob papel de administrador/tesoureiro e a identificação em relatórios/exportação passa pelas RPCs restritas. O teste SQL nega leitura direta da coluna sensível.
- Testes locais de FIN-C e FIN-D: `npm run typecheck` e ESLint focado concluídos. Testes SQL de FIN-A passaram no CI descartável; aguardar checks finais das demais branches e corrigir eventuais falhas antes de revisão. Usar apenas usuários sintéticos. Não tocar Evolution, workers, flags, containers ou produção.

## 2026-12-21 · FIN-B: operações e regras de negócio (branch `codex/finance-b-services`)

- Branch empilhada sobre FIN-A `879efd1`, isolada de Evolution e do PR bíblico #49. A migration `20261230191000_finance_operations.sql` adiciona RPCs para categorias, receitas/despesas, correção/anulação atômica, Pix exclusivo do administrador, resumo textual e CSV auditado com limite de 5.000 linhas.
- `src/lib/finance.ts` converte valores pt-BR para `bigint` sem ponto flutuante e gera CSV sem identificação por padrão, protegendo células textuais contra fórmulas. `src/lib/finance-server.ts` revalida vínculo e papel financeiro antes de consultas/exportação; as RPCs revalidam no banco.
- `supabase/tests/finance_operations.sql` usa apenas identidades/igrejas sintéticas e rollback. Testes locais: Vitest de valores/CSV, TypeScript, ESLint e parse PostgreSQL; resultado final do CI descartável ainda precisa ser conferido. Nenhum banco remoto, worker ou configuração de produção foi alterado.

## 2026-12-21 · FIN-A: banco, autorização e isolamento (branch `codex/finance-a-security`)

- Escopo financeiro aprovado pelo usuário em `docs/product/financial-module-mvp.md`; esta branch parte de `codex/financial-module-spec` em `6640435`, separada do PR bíblico #49 e das branches Evolution.
- Migration aditiva `20261230190000_finance_core.sql`: ativação única sob lock por gestor ativo; acesso financeiro explícito, categorias, lançamentos em centavos, eventos de auditoria, configurações Pix, exportações auditáveis e recuperação excepcional. RLS nega leitura financeira a membros e outras organizações; `member_contribution_info` retorna apenas Pix publicado à igreja vinculada. Escritas diretas não são concedidas.
- Teste SQL descartável e sintético em `supabase/tests/finance_core.sql`. Ainda não há dados financeiros reais, aplicação de migration em banco remoto, merge ou deploy. A próxima etapa FIN-B adiciona RPCs de lançamentos, correções, categorias, Pix e exportação, com verificações negativas.
- Evitar alterações em Evolution, workers, flags, containers e recursos de produção. Validar a migration e o teste SQL na pilha Supabase descartável antes de integrar qualquer branch financeira.

## 2026-12-19 · Pré-deploy do PR #48: limite de atraso também na outbox (branch `fix/flow-weekly-occurrence-results`; sem merge, deploy, flag, VPS ou banco hospedado)

- CI do PR #48 em `ce88525`: 7/7 verdes. O log de `auth-stack-smoke` (run `50430750873`) mostra o teste SQL semanal executando as asserções novas; a migration `20261229150000` é aplicada pelo `supabase start` do job (a tabela nova é consultada pelo teste). Sem comentários de revisão além do aviso do Vercel; mergeável.
- Lacuna achada na revisão: o limite de 1 hora só protegia a **preparação**. Uma mensagem semanal já em `communication_outbox` como `pendente` (worker parado, flags de envio desligadas, piloto vencido) seria enviada pelo claim do worker mesmo dias depois, porque o claim só exige `scheduled_at <= now()`.
- Correção (na mesma migration, ainda não aplicada em lugar nenhum): `koinon_private.flow_weekly_expire_stale()` cancela mensagens semanais Evolution `agendada`/`pendente` com mais de 1 hora de atraso (`error_code=last_error='weekly_occurrence_expired'`, tentativa `cancelled`, campanha cancelada quando nada ativo resta, ocorrência `perdida`/`nao_processada` quando todas expiram). É chamada a cada tick de `flow_prepare_weekly_due` e no início de `evolution_campaign_claim_serialized()` (corpo copiado sem alteração, só com essa chamada), então vale mesmo se só o worker ou só o pg_cron estiver rodando. Só toca mensagens de automação `semanal`; campanhas comuns e o envio manual não mudam.
- `sem_destinatarios` agora tem caso no teste SQL. Também novos: mensagem preparada envelhecida não é reclamada, fica cancelada com tentativa, campanha cancelada e ocorrência registrada.
- Verificado localmente: Vitest `flow-delivery`, `flow`, `flow-weekly`, `flow-migration` (20/20), `npm run typecheck`, ESLint, sintaxe SQL e PL/pgSQL com `pglast`. A execução SQL real depende do CI deste push.
- PRs: #44, #46 e #47 estão mergeados na `main` (as migrations `20261229120000` a `20261229140000` já estão lá). O PR #26 (layout de congregações) segue aberto e não é necessário para automações e campanhas. O commit `0cb2a10` só acrescenta 8 linhas de HANDOFF.

## 2026-12-18 · Rotina semanal: resultado de cada ocorrência e limite de atraso (branch `fix/flow-weekly-occurrence-results`, sobre `fix/flow-delivery-clarity`; Claude Sonnet 5.5; commits locais, sem push, merge, deploy, flag, VPS, banco hospedado ou mensagem real)

- Commits anteriores desta cadeia: `b3e8062` (clareza de provedor/estado) e `eeb0f00` (avisos só com o que a tela enxerga; `aceita` com contador próprio; mensagem do Evolution parada na fila há mais de 5 min aparece como atrasada). A tela vê canal e piloto (`flow_weekly_channel_authorized`), **não** as flags de envio do servidor; o aviso diz isso.
- Migration nova e aditiva `20261229150000_flow_weekly_occurrence_results.sql` (local, não aplicada): tabela `communication_automation_occurrences` (única por rotina + horário, RLS só gestor) e `flow_prepare_weekly_due` reescrita com a mesma assinatura, o mesmo pg_cron, as mesmas chaves de idempotência, a mesma revalidação de consentimento e o mesmo claim.
- **Regra de atraso: tolerância de 1 hora** (`flow_weekly_late_after()`; `flowWeeklyGraceMinutes` na tela). Dentro dela e com impedimento: resultado `aguardando` com motivo (canal, piloto, organização, modelo) e nova tentativa a cada minuto. Depois dela: `perdida`, nunca enviada, `next_run_at` na próxima semana; o gestor pode avisar pela Central de disparos. Também registra `preparada`, `sem_destinatarios`, `sem_elegiveis` e `cancelada` (rotina pausada/editada). Um resultado final nunca é sobrescrito.
- Interface: Histórico lista as ocorrências com o motivo; o painel da rotina mostra a última. `src/lib/flow.ts` (`flowOccurrenceResult`), `src/components/flow-panel.tsx`, `src/app/area/[module]/page.tsx` (tolera tabela ausente), fixture `?state=weekly`.
- Rodou e passou: Vitest `flow-delivery`, `flow`, `flow-weekly`, `flow-migration` (18/18, inclui asserções estáticas da migration); `npm run typecheck`; ESLint nos arquivos alterados; `tests/flow-visual.spec.ts` (9/9, com a tela da rotina semanal, histórico e 390 px sem extravasamento); sintaxe SQL e PL/pgSQL da migration e do teste SQL com `pglast` (somente sintaxe); captura visual local do Histórico e do painel.
- **Não rodou**: a migration e `supabase/tests/flow_weekly_routines_homologation.sql` (reescrito: ocorrências de 15 e 8 dias atrás agora seriam "perdidas", então usam atrasos dentro da hora, e foram acrescentados aguardando, recuperação, perdida, atrasada saudável, piloto e pausa) só podem ser executados no `auth-stack-smoke` do CI ou em stack local descartável; Docker/Postgres não existem nesta máquina. `tests/flow.spec.ts` e `playwright-cli` também não rodaram. Falta cobrir no SQL o caso `sem_destinatarios`.
- Próxima ação: abrir o PR, confirmar o CI (principalmente a etapa SQL semanal e a prova do pg_cron), só depois aplicar a migration no banco de teste do operador e executar o teste agendado para o próprio número (roteiro em `docs/product/weekly-verse-automation-mvp.md`). Pausar a rotina ao terminar, senão repete na semana seguinte.

## 2026-12-18 · Análise do DeskcommCRM e clareza de envio no Flow (branch `fix/flow-delivery-clarity`, criada de `feat/interface-acolhedora` em `0cb2a10`; Claude Sonnet 5.5; sem commit, push, merge, deploy, flag, VPS ou migration hospedada)

- Análise somente leitura do Deskcomm (MIT) pela API do GitHub; nada clonado nem executado. Resultado, classificação por ideia e passos de teste: `docs/product/deskcomm-reference-analysis.md`.
- Causa do aviso confuso: o aviso "Simulação manual" vale só para as 4 automações antigas (provider `simulado`, sem worker). A rotina semanal grava `provider='simulado'` na automação mas envia por `evolution`; a tela mostrava "Simulado" para ela, e o status `aceita` (gravado pelo worker Evolution) não tinha rótulo nem contador.
- Correção só de interface e testes, sem migration: `src/lib/flow.ts` (`flowProviderLabel`, `flowMessageDeliveryNote`, `summarizeFlowMessages`, status `aceita`/`lida`), `src/components/flow-panel.tsx` (aviso por tipo, provedor da semanal, nota por mensagem, contadores), `src/app/area/[module]/page.tsx` (seleciona `provider` da outbox), fixture `src/app/visual-test/automacoes/page.tsx` (`?state=weekly`).
- Testes que rodaram e passaram: `npm test -- --run` em `flow-delivery`, `flow`, `flow-weekly` e `flow-migration` (12/12); `npm run typecheck`; `npx eslint` nos arquivos alterados; `npx playwright test tests/flow-visual.spec.ts` (9/9, incluindo 320 a 1920 px sem extravasamento e o caso novo da rotina semanal); `git diff --check`. Não rodaram: `tests/flow.spec.ts` e SQL (precisam de stack descartável), inspeção com `playwright-cli`, CI.
- Pendências recomendadas (não implementadas): registrar ocorrência semanal pulada com motivo e limitar o atraso da ocorrência (hoje, com canal desconectado, `flow_prepare_weekly_due` faz `continue` sem registro e sem avançar `next_run_at`); aniversário depende de `birth_date` em `people` (dado pessoal, `koinon-security`).
- Próxima ação: revisar e commitar esta branch; depois o teste agendado real da rotina semanal, só com decisão explícita do operador (migrations no banco de teste, flags, piloto Evolution que vence em 2026-12-22).

## 2026-12-18 · Verificação do CI do PR #47 (cabeça `59592c4`; sem merge, deploy, flag, VPS ou migration hospedada)

- Run `50367343750` (Koinon CI) em `59592c4`. Tentativa 1: `quality`, `isolated-sql`, `infrastructure` e `Evolution 2.3.8 runtime compatibility` verdes; `auth-stack-smoke` foi **cancelado de fora** na etapa 20 (aos 21 min, limite de 30; não foi timeout nem falha de teste). Ficaram sem rodar: resto da etapa 20 (`manual_person`, `member_experience`, `member_experience_03`, `whatsapp_concurrency`), 21 (envio simulado WhatsApp), 22 (serviço de canal) e 23 (rollout/rollback de identidade). 21 e 22 e a concorrência de WhatsApp tocam o outbox, que a migration `20261229140000_flow_weekly_evolution_bridge.sql` altera, então foi necessário rodá-las.
- Reexecutado só o job `auth-stack-smoke`. Tentativa 2 falhou na etapa 15 em `tests/mobile-navigation.spec.ts:64` (alvos de toque de `/visual-test/dashboard`: 93,8% < 95%; "Abrir pessoas" e "Abrir cuidado" medidos 44 px). Não reproduziu: passou na tentativa 1 no mesmo SHA e 16/16 localmente (`--repeat-each=8`, 320 e 390 px). Tratado como oscilação de medição sob carga do runner; causa exata não identificada, nenhum teste foi alterado ou afrouxado. Se voltar a falhar, estabilizar a sonda esperando `document.getAnimations()` antes de medir (`.work-dashboard > *` usa `k-rise`).
- Tentativa 3: `auth-stack-smoke` verde, todas as etapas 15 a 23 com sucesso. Run final `success` com os cinco jobs verdes.
- A prova semanal registrou `PASS real pg_cron tick -> weekly campaign/outbox -> existing worker -> fake Evolution exactly once`. Ela é distinta do `PASS beat -> RabbitMQ -> Celery worker -> fake Evolution ...` da campanha alvo comum: a semanal semeia uma rotina vencida (`flow_weekly_cron_seed.sql`), não chama `flow_prepare_weekly_due`, espera o tick real do pg_cron gerar campanha e outbox, e confere uma única linha `aceita` (provider `evolution`, `attempts=1`, `campaign_id` preenchido) e exatamente 1 requisição ao provedor falso. Provedor falso e dados sintéticos; nenhum envio real.
- PR #46 (`7a9c5fd`): última rodada verde nos cinco jobs, mergeável, sem merge. PR #47: aberto, sem merge. Branch local avançada por fast-forward de `d2e9983` para `59592c4`.

## 2026-12-18 · Rotinas semanais Flow, separadas do redesign

- Branch de automação `codex/weekly-flow-main` baseada na main atual `9c2b51c`, para manter o PR #46 focado e evitar incluir os 93 arquivos do redesign. O worktree separado `codex/automation-main-integration` conserva a revisão/integração local do PR #47 (`d2e9983`) e o commit de integração `13afe90`; nenhuma branch original foi alterada.
- O cherry-pick do recurso semanal sobre a main teve um conflito em `src/lib/flow.ts`: mantidos os rótulos de status atuais da main e combinado o gatilho semanal. FlowPanel foi adaptado diretamente sobre a versão atual da main, preservando Dialog Radix, abas acessíveis, estados, ações e consultas.
- Integração da automação traz nome/modelo, dia e hora de Brasília, prévia, canal Evolution, destinatários retornados pelas consultas elegíveis, seleção até 20 e indicação de próxima execução. Ativação exige canal autorizado e destinatários elegíveis; rascunho pausado pode ser salvo sem canal. Simulação manual só fica disponível nas automações antigas; rotina semanal usa scheduler e claim Evolution existentes.
- Migrations novas locais renumeradas por colisão com `20261228120000_commercial_courtesy_access.sql`: `20261229130000`, `20261229133000`, `20261229140000`, ordenadas após `20261229120000_evolution_channel_pilot_gate.sql`. Nenhuma migration histórica ou hospedada foi alterada/aplicada.
- CI `50330856095` no SHA `491ffda636b5ffeccc4ccf717e19894edd3b72a3` concluiu verde em `quality`, `Evolution 2.3.8 runtime compatibility`, `isolated-sql`, `infrastructure` e `auth-stack-smoke`. O SQL semanal passou com os casos de rotina pausada, repetição/idempotência, claim, consentimento revogado, canal desconectado e piloto inválido. O smoke assíncrono passou com `PASS real pg_cron tick -> weekly campaign/outbox -> existing worker -> fake Evolution exactly once`, em stack descartável, dados sintéticos e stub falso. Os erros `destination stream errored`/`aborted` registrados pelo servidor web durante Playwright não falharam os testes: o passo autenticado terminou com sucesso.
- Verificação local: `npm ci --ignore-scripts --no-audit --no-fund`; `npm test -- --run src/lib/flow-weekly.test.ts` (3/3); `npx eslint` focado; `npm run typecheck`; `node --check deploy/homologation/ci/evolution-stub.mjs`; `Git/bin/bash.exe -n deploy/homologation/ci/campaign-runtime-smoke.sh`; `git diff --check`; teste focado `node --test deploy/homologation/ci/evolution-stub.test.mjs` (1/1). SQL/pg_cron dependem do CI com Supabase descartável. Sem mensagens reais, flags, VPS/produção, deploy ou merge.
- PR #46 está aberto sobre `main`, cabeça documental `21aee25` (implementação validada em `491ffda`); PR #47 permanece aberto e sem alteração remota. O redesign segue no worktree local `codex/automation-main-integration` (`13afe90`, `8964411`), separado para revisão posterior. Nenhum merge, deploy, migration hospedada, alteração de flags, VPS/produção ou envio real ocorreu.

## 2026-12-18 · revisão de regressão do PR #46

- A main continua em `9c2b51c`; o PR #46 estava em `21aee25`, cujo commit anterior `491ffda` tem CI completo verde e `21aee25` altera apenas documentos. Na revisão final foi encontrada e corrigida a remoção acidental do filtro `archived_at IS NULL` da consulta do FlowPanel. Também foi acrescentada ao SQL descartável uma asserção que rejeita pessoa de outra organização. O primeiro CI pós-correção falhou nessa chamada de teste porque literais `NULL`/dia/horário estavam sem casts para a assinatura do RPC; casts foram adicionados, aguardando nova execução.
- Revisão estática do envio: ações atuais de simulação manual continuam usando `simulate_flow_messages`; o worker Evolution segue no claim serializado, `channel_message_begin`, revalidação de consentimento/telefone, canal, piloto e pausa. O SQL semanal preserva a chave única por organização/ocorrência/destinatário e as FKs/validações de organização. Casos SQL em CI já passaram na versão anterior à correção; nova execução aguarda as mudanças acima.
- A integração do PR #47 será preparada em novo worktree sobre o head final do #46. A branch existente `codex/automation-main-integration` permanece preservada.

## 2026-12-17 · preferência de tema na Bíblia do membro

- Relato: ao abrir `/comunidade/biblia`, a interface do membro inteira muda para fundo escuro sem ação explícita. Causa identificada em `community-experience.css`: regras `prefers-color-scheme: dark` só aplicavam o tema escuro quando a Bíblia estava presente, embora o restante do portal use tema claro. Removidas as duas regras específicas; Bíblia e navegação agora mantêm a mesma paleta do portal. A regressão existente em `member-daily-scripture.spec.ts` foi atualizada para exigir a mesma cor de fundo em tema claro e escuro. Nenhuma lógica, dado ou integração alterada.
- Correção na branch `fix/member-bible-theme`, baseada no merge `32516277`. A regressão existente compara o fundo do portal e do leitor antes/depois de emular tema escuro. Suite/CI ainda não executados. Inspeção visual local ficou bloqueada: `playwright-cli` não está instalado e o Chromium disponível no runner aponta para um binário ausente; a tentativa de dev server também não resolve dependências porque Turbopack rejeita o `node_modules` compartilhado fora do workspace. Homologação e publicação pendentes. O working tree original do ciclo do gestor foi preservado.

## 2026-12-17 · CI: FLUXO AUTENTICADO E INFRAESTRUTURA

- CI 50056241180: quality, isolated-sql, Evolution runtime e infrastructure passaram. O ME02 concluiu suas 7 fases: login/tour, convite/aprovação em duas igrejas, persistência do tour, perfil/foco, reflow 320–1600, troca de organização, revogação/logout. A infraestrutura confirmou o teste Docker após isolar KOINON_WHATSAPP_SUPPORTED=false em subshell.
- O job autenticado falhou depois no teste de campanhas porque `getByRole(heading, {name: "Comunicação"})` correspondia ao título e ao subtítulo "Comunicação da comunidade". Assertivas agora pedem nome exato; requer nova rodada CI. Isso surgiu após o subtítulo visual de Comunicação e não envolve envio: autorização continuou bloqueada.
- Felipe prefere executar os comandos de atualização da HML em seu terminal da VPS. O agente não tem chave SSH/terminal do usuário. O runbook incrementa só um alvo/base específico; a nova versão está 305 commits à frente do alvo nele documentado. Não usar o procedimento antigo sem adaptar/validar backup, migrations, base instalada e rollback. VPS e produção continuam sem alteração.

## 2026-12-17 · CAUSAS DO CI E ACESSO À NAVEGAÇÃO

- O CI do commit a42a73e identificou a causa do ME02: em uma janela desktop de altura limitada, os links longos da navegação empurravam Minha conta para fora da viewport; a regra antiga permitia overflow do menu lateral. A navegação lateral agora rola dentro da área disponível e mantém a conta acessível. Teste regressivo novo em 1280×480 abre o menu e acessa uma ação sintética; regressão integrada: 14/14, axe sem violações nas 12 combinações anteriores; typecheck, ESLint focado e Bash syntax passaram.
- Causa do smoke Docker: o caso de rollback definia KOINON_WHATSAPP_SUPPORTED=false em assignment-only e o valor vazava para o caso seguinte, removendo worker-whatsapp mesmo com dispatch configurado. A verificação negativa agora roda em subshell isolado. CI ainda precisa comprovar ambas as correções.
- Handoff: o usuário deseja testar uma versão atualizada de homologação antes de qualquer release. Seguir docs/operations/homologation-incremental-update.md somente depois de CI verde e conferir se o alvo/base ainda são aceitos por esse runbook; ele atualmente documenta outro commit e deve ser adaptado com segurança. Não atualizar produção.

## 2026-12-17 · GESTOR UNSLOP: HOMOLOGAÇÃO TRANSVERSAL (branch `design/gestor-cuidado-unslop`, PR 44)

- Auditoria integrada dos seis módulos (Visão geral, Pessoas, Cuidado, Jornadas, Automações, Comunicação) e navegação compartilhada: 65 testes Playwright existentes passaram; acrescentados 13 testes de regressão com fixture de Pessoas exclusiva de desenvolvimento. As doze combinações 390/1440 px ficaram sem overflow, erros de página, animação longa em movimento reduzido ou violações axe nas tags WCAG 2.0/2.1/2.2 A/AA + boas práticas verificadas. Cadastro por teclado, Escape/foco, vazio e indicadores indisponíveis também passaram. Corrigidos dois elementos de paginação desabilitada com contraste 4,38:1 usando token de texto secundário. Nenhuma mudança nas regras ou dados; sem submissão real. TypeScript, ESLint focado e sintaxe bash validados.
- CI anterior 49942773835: quality, isolated-sql e Evolution runtime passaram; auth-stack-smoke excedeu o limite global de 180 s no ME 02, sem operação específica identificada, e infraestrutura falhou no smoke do script de WhatsApp. ME 02 agora registra fases e limita espera de ações/navegação, mantendo o limite global; workflow conserva screenshots sintéticos ME02. Não demonstra correção da causa. Teste Docker agora captura toda a saída de `services` antes de `grep -qx`, evitando encerramento prematuro do pipe e propagando erros reais. Fragilidade demonstrável, mas não comprovada como causa da falha remota.
- Novo CI inclui a regressão transversal. Sem Docker/Supabase local; smoke de infraestrutura e autenticação dependem do CI. A auditoria axe é parcial e não equivale a conformidade WCAG integral; métricas de desempenho de produção não medidas. Manter draft, sem merge/deploy e sem mensagens reais, até CI e homologação autenticada.

## 2026-12-16 · GESTOR UNSLOP: COMUNICAÇÃO (branch `design/gestor-cuidado-unslop`, PR 44)

- Última área do ciclo visual aprovado: conexão Deep/Gold, estado, provedor e pausa explícitos, métricas distintas para envio/entrega, fila, falha e incerteza; números simulados neutros, aviso restrito ao canal e não a campanhas de outros provedores. Composição e histórico responsivos; prévia local dos rascunhos e biblioteca de modelos com conteúdo real, Dialog compartilhado, dados fictícios completos e nenhuma indicação fictícia de entrega. Campanhas preservam etapas, filtros, revisão e autorização; fallback legado recebe tratamento visual compatível. CTA de campanha só para gestor, e conexão pausada encaminha a gerenciar, não a enviar. Nenhuma alteração em actions, APIs, flags, persistência, consentimento ou integrações.
- Verificado: TypeScript, ESLint focado, Vitest 32/32 (5 arquivos: message-templates, campaign-form, whatsapp-center, whatsapp e center), Playwright 19/19 (communication-visual 8, px05-pairing-reliability 10, whatsapp-center 1), 320/390/768/1024/1440/1920 px, editor com teclado e foco devolvido, confirmação sem disparo, campanha (texto e público), conexão pausada/vazia, legado e pareamento simulado. Capturas reais dos componentes em fixture sintética de desenvolvimento revisadas em desktop/celular; imagens rastreadas de evidência anteriores restauradas. Não houve confirmação de disparos reais nem teste autenticado contra produção.
- CI anterior 49939780666: quatro jobs verdes; auth-stack-smoke repetiu timeout de 180s no ME 02 (`member-experience-02-auth.spec.ts`). Causa não comprovada. Próximo: auditoria transversal/autenticada e investigação do CI antes de merge/deploy. Manter draft.

## 2026-12-16 · GESTOR UNSLOP: AUTOMAÇÕES (branch `design/gestor-cuidado-unslop`, PR 44)

- Etapa aprovada: resumo das mensagens carregadas, significado visual dos estados, lista com provedor explícito e sequência gatilho → consentimento → mensagem, prévia Deep/Gold sem confirmação de entrega fictícia. Editor agrupado no Dialog compartilhado, seleção atualizada por ID, abas com teclado. Data programada exibida em Brasília (compatível com interpretação -03:00 da action); prévia usa somente o modelo selecionado. Simulação manual explicitamente organizacional e limitada ao provedor simulado. Sem mudanças nas actions, SQL, consentimentos, permissões, conectividade ou envios.
- Verificado: TypeScript, ESLint focado, Vitest flow + flow-migration 5/5; Playwright flow-visual 8/8 em 320/390/768/1024/1440/1920 px, editor, foco restaurado, abas por teclado, data local, provedor externo e vazio. Capturas sintéticas de desktop e celular revisadas. Fixture exclusiva de desenvolvimento; não houve submissão dos formulários nem envio real. Sem homologação autenticada.
- CI da etapa anterior 49937427790: quatro jobs verdes e auth-stack-smoke falhou novamente por timeout de 180 s no ME 02 (`member-experience-02-auth.spec.ts`); causa ainda não demonstrada. Manter draft e sem deploy até investigação/revisão.

## 2026-12-16 · GESTOR UNSLOP: JORNADAS (branch `design/gestor-cuidado-unslop`, PR 44)

- Quarta etapa aprovada: biblioteca com amostras de etapas reais e contagens/estados explícitos, rascunho Ivory/Gold Ink, publicação verde e arquivamento neutro; editor com título editorial, controles ordenados, prévia em Deep/Gold e atalhos internos no celular. Nenhuma alteração nas regras de edição, persistência, publicação, permissões, dados ou consentimento.
- Verificado: `npm run typecheck`, ESLint focado, Vitest care-journey, journey-board e journey-instances 16/16, Playwright `journey-builder.spec.ts` + `journey-board.spec.ts` 10/10 (inclui regressão de amostra real, atualização de prévia e âncoras). Inspeção direta adicional em 320/390/768/1024/1440/1920 × lista/editor sem overflow, texto-limite e zero etapas com publicação desabilitada; zero erros de página. Capturas revisadas, evidências rastreadas restauradas. CLI dedicada bloqueada por EPERM; Playwright direto e suíte com fixture sintética. Sem homologação autenticada ou alegação WCAG integral.
- CI anterior 49934855486: quatro jobs verdes, auth-stack-smoke novamente timeout de 180s no ME 02 (`member-experience-02-auth.spec.ts`). Causa não comprovada. Novo CI da branch deve ser acompanhado; manter em draft e não implantar em produção até resolução/revisão.

## 2026-12-16 · GESTOR UNSLOP: CUIDADO PASTORAL (branch `design/gestor-cuidado-unslop`, PR 44)

- Terceira etapa aprovada: destaque Deep para pessoas únicas, números tabulares, próximo passo com linha Gold, tarefas atrasadas em vermelho e prioridades/estados escritos. Layout das jornadas, quadro legado, abas, tarefas e histórico refinados sem alterar dados, permissões, endpoints ou regras de acompanhamento. Indicador indisponível explicitado; prioridade não é inventada quando não há tarefa. Corrigida precedência CSS do recolhimento dos filtros legados no celular; regressões cobertas.
- Verificado: `npm run typecheck`, ESLint focado, Vitest care-workspace, care-legacy-board, care-tasks e care-overview 37/37, Playwright `care-unified.spec.ts` 19/19 em Chromium local com fixture sintética, 320/375/768/1280/1920 px, abas, filtros, teclado, URL, tarefa e visões. Capturas locais revisadas; evidências rastreadas restauradas. CLI dedicada bloqueada por EPERM, Playwright direto e suíte utilizados. Inspeção adicional: 12 combinações (320/390/1024/1440 × ambos/vazio/indisponível) e quadro personalizado em quatro larguras, sem overflow nem erro de página. Teste de ação recusada na fixture gera erro esperado de Supabase ausente; autenticação real não validada neste ambiente.
- CI do commit anterior (run 49930508500) novamente 4 jobs verdes e timeout de 180 s no ME 02 (`member-experience-02-auth.spec.ts`). Causa não comprovada; não mesclar ou publicar até investigar/testar a branch. Sem deploy.

## 2026-12-16 · GESTOR UNSLOP: PESSOAS (branch `design/gestor-cuidado-unslop`, PR 44)

- Segunda etapa aprovada: lista, filtros, cadastro/edição e ficha da pessoa. Indicadores agrupados, iniciais locais, membro verde, visitante Ivory/Gold Ink, arquivado neutro; perfil com foco na visão geral. Sem alteração de rotas, dados, regras, permissões, consentimentos, integrações ou dependências.
- Verificado: TypeScript e ESLint dos TSX alterados; Vitest people-list e people-migration 4/4. Chromium local via Playwright direto: 20 combinações (320/390/768/1024/1440 × lista/perfil/vazio/indicadores indisponíveis), sem overflow de viewport, tipografia Fraunces nos títulos; modal abre, Escape restaura foco; abas do perfil mobile alternam seção; sem erros de página. Fixture sintética temporária removida (perfil reproduzia a estrutura, não a rota autenticada). CLI dedicada bloqueada por EPERM no socket. Sem alegação WCAG integral.
- CI da etapa anterior (run 49926625797): quatro jobs passaram; auth-stack-smoke falhou por timeout de 180 s em ME 02 (`member-experience-02-auth.spec.ts`). Causa ainda não demonstrada. Nova execução deve validar a branch inteira; manter draft até revisão e testes autenticados. Sem merge ou deploy.

## 2026-12-16 · GESTOR UNSLOP: VISÃO GERAL E NAVEGAÇÃO (branch `design/gestor-cuidado-unslop`, base `8b434ad`)

- Direção aprovada pelo usuário: cuidado pastoral humano, acolhedor e organizado. Preservados marca, Geist/Fraunces, rotas, contratos e autenticação. Nenhuma mudança de produção, banco, integrações ou área do membro.
- Auditoria: referência anterior com superfícies de peso equivalente, números pequenos e descrições ocultas, atraso sem cor própria quando a prioridade é baixa/média e trilhas com pouca presença. Refinamento em `src/app/salmo23-refresh.css`: cuidado como foco, indicadores em bloco com detalhe, atalhos agrupados, navegação discreta, estados semânticos e composição pela largura disponível. `src/components/area-dashboard.tsx` só distingue a classe visual de atraso.
- Verificado: `npm run typecheck` passou; `npm test -- --run src/lib/area-shell-state.test.ts` 4/4; `product-evolution-dashboard.spec.ts` + `product-evolution-shell.spec.ts` 4/4 em Chromium local, com config temporária para o executável (sem alterações em testes). Reflow 320/390/768/1024/1440/1920, zoom 200%, foco, estados vazio/erro/restrito, drawer e colapso. Inspeção adicional via Playwright direto: console sem erros e movimento reduzido 0s. CLI dedicada bloqueada por EPERM no socket; não executou a inspeção. Evidências originais restauradas. Sem alegação WCAG integral.
- Próximo: revisão visual do usuário e adoção incremental nos módulos, sem merge/deploy automático. CI e homologação da branch ainda pendentes.

## 2026-12-16 · PRs 34–41 INTEGRADOS NA `main` (`ac2f3a8`); SEM DEPLOY

- CI da `main` verde. `salmo23.tech` (VPS) e `koinon-seven.vercel.app` inalterados após os merges.
- Próximo, por operador: homologação e deploy só do frontend conforme `deploy/production/ui-ux-release-runbook.md`. Campanhas e flags da Evolution sem mudança.
- PR 42 integrado (`ba61427`): é o commit de código da release. Pendentes: PR 26 e piloto Evolution, que vence em 2026-12-22.
## 2026-12-16 · TRÊS TESTES PLAYWRIGHT QUE FALHAVAM NO `main` @ 167441f (branch `fix/testes-visuais-main`, rebaseada em ac2f3a8 com as PRs 34–41; PR aberto, sem deploy ou merge)

- **ME 02** (teste e produto): o início redesenhado não usa mais `.community-button`; o teste agora mede os atalhos e exige nenhuma transição no portal com movimento reduzido. Passando desse ponto apareceu um defeito real: com zoom de 200% a 390 px havia rolagem horizontal pela grade de atalhos. Corrigido em `salmo23-refresh.css` com consulta de contêiner (uma coluna abaixo de 239 px de largura útil).
- **Shell** (teste): desde o LEGAL 01 o menu recolhido só é gravado com cookies de preferências. O teste cobre a recusa (não grava) e a autorização (persiste).
- **PX 05** (teste): `clock.install` deixa o relógio correr com o tempo real; o caso de cadência agora usa `pauseAt`, e `tick` cede por `MessageChannel` (o `setTimeout` falso trava com o relógio parado).
- **Verificado:** os três specs, 13 casos, 3 repetições (39/39); `member-daily-scripture` e `member-experience-prototype` 5 passam, 1 pulado. Imagens de `docs/evidence` restauradas depois das execuções.
- **CI:** `px05-pairing-reliability` já roda no `ci.yml`. ME 02 e shell passam a rodar no `auth-stack-smoke`. Outros casos de PX 05 seguem com o relógio correndo (passam).
- **Sobre ac2f3a8 (sem `.env`, sem Supabase):** Playwright completo 132 passam, 55 pulados, 9 falham; os mesmos 9 (`commercial-01`, `flow`, `member-experience-*-auth`) falham na `main` pura nesse ambiente.

## 2026-12-16 · RELEASE UI/UX: PRs 34–41 PRONTOS PARA INTEGRAÇÃO (sem merge nem deploy)

- Roteiro: `deploy/production/ui-ux-release-runbook.md`. Merge na ordem, com commit de merge. Publicar só o frontend; **não** usar `scripts/deploy/update.sh` com overlay Evolution (`--remove-orphans`).
- Ensaio sobre `main` @ `167441f`: sem conflitos. PR 26 conflita e ficou fora.
- Os três testes visuais antigos estão em sessão e branch separadas.

## 2026-12-16 · UX PR 7: CONSULTAS DE SESSÃO COMPARTILHADAS NA RENDERIZAÇÃO

- `getSessionUser`, `getPilotSession` e `loadPendingLegal` usam `cache()` do React: o layout e a página não repetem as consultas no mesmo pedido (sem efeito entre pedidos nem em actions).
- Medido em `next dev` com 150 ms por consulta (mediana da primeira carga): Pessoas 1298 ms na `main`, 1677 ms antes e 1265 ms depois do ajuste.
## 2026-12-16 · UX PRs 36–41: CORREÇÕES APÓS O CI

- Testes ajustados às mudanças de interface (filtros no celular, texto do cancelar, formulário de inscrição); abas da Central voltaram a rolar com indicador; tutorial reabre na moldura persistente.
- Suíte sem backend no último ramo: 111 passam, 1 pulado; 3 falhas iguais às do `main` e fora do CI (`member-experience-02-visual`, `product-evolution-shell`, `px05-pairing-reliability` consulta a cada 6 s).

## 2026-12-16 · UX PR 8: DIAGNÓSTICO DAS CAMPANHAS NA VPS (branch `worktree-ux-pr8-campanhas-vps`, sobre o PR 40; só documentação; sem acesso à VPS)

- **Documento:** `deploy/production/campaigns-activation-diagnosis.md`. Riscos: piloto Evolution do runbook vence em 2026-12-22; só o overlay de campanhas perde o provedor `evolution` e o envio individual; a lista de destinatários permitidos não limita campanhas; flags web só valem em `frontend.env`.
- **Não verificado:** ambiente real e combinação de overlays com Docker.

## 2026-12-16 · UX PR 7: NAVEGAÇÃO PERSISTENTE (branch `worktree-ux-pr7-navegacao`, sobre o PR 39; sem merge nem deploy)

- **Mudanças:** a moldura de `/area` é montada uma vez no layout (`getShellContext` + `AreaShellFrame`); `AreaShell` das páginas só repassa o conteúdo; cada página continua chamando `getAreaContext` e o RLS não mudou. Vínculos ordenados por igreja para layout e página escolherem a mesma quando o endereço não informa. Menus fecham ao navegar; esqueleto cobre só o conteúdo.
- **Limite:** o menu pode ficar desatualizado após revogar ou mudar um vínculo, até recarregar; as páginas continuam recusando.
- **Verificado:** typecheck, lint, Vitest (381 passam, 2 pulados; falha conhecida `connect-ai.integration`); no navegador, a mesma moldura em cinco telas a 1440 e 390 px e troca entre duas igrejas, sem erro de console.
- **Correção do CI:** como a tela fica montada, "Reiniciar tutorial" não reabria o tour; o componente agora segue o progresso enviado pelo servidor, e o conteúdo é remontado ao trocar de igreja.
- **Próximo:** separar as consultas do painel de `getAreaContext` (desempenho).

## 2026-12-16 · UX PR 6: PLATAFORMA E MEMBRO NO CELULAR (branch `worktree-ux-pr6-admin-membro`, sobre o PR 38; sem merge nem deploy)

- **Mudanças:** cabeçalho da plataforma compacto e com a navegação inteira; igrejas em cartões até 640 px; contraste do avatar da igreja e nome do link inicial do membro; abas da Central quebram linha. Só interface.
- **Verificado:** typecheck, lint, Vitest (378 passam, 2 pulados; falha conhecida `connect-ai.integration`); telas medidas sem rolagem lateral nem violação axe.
- **Próximo:** navegação persistente.

## 2026-12-16 · UX PR 5: DASHBOARD E CUIDADO NO CELULAR (branch `worktree-ux-pr5-dashboard-cuidado`, sobre o PR 37; sem merge nem deploy)

- **Mudanças:** "Minhas prioridades" antes de "Acompanhar hoje" (vale também no desktop); no celular, listas de apoio com 3 itens, formulário de inscrição e filtros do Cuidado recolhidos, cabeçalhos de Pessoas e Automações compactos. Só interface.
- **Verificado:** typecheck, lint, Vitest (378 passam, 2 pulados; falha conhecida `connect-ai.integration`); sem rolagem lateral nem violação axe nas telas medidas. E2E de jornadas ajustados para o botão "Inserir pessoa", a validar no CI.
- **Próximo:** área administrativa e área do membro.

## 2026-12-16 · UX PR 4: CAMPANHA EM QUATRO ETAPAS (branch `worktree-ux-pr4-campanha-etapas`, sobre o PR 36; sem merge nem deploy)

- **Mudanças:** Mensagem, Destinatários, Agendamento e Revisão; o rascunho é salvo pelo botão ou ao pedir a revisão, que sempre age sobre o salvo; botões da Central que repetiam as abas removidos (fica "Nova campanha"). Ações de servidor, RPCs, consentimento, limites, idempotência, cancelamento e flags inalterados.
- **Verificado:** typecheck, lint, Vitest (378 passam, 2 pulados; falha conhecida `connect-ai.integration`); quatro etapas percorridas em 320, 390 e 1440 px com backend sintético. E2E de campanhas atualizados, a validar no CI.
- **Próximo:** Dashboard e Cuidado no celular.

## 2026-12-16 · UX PR 3: TEXTOS, CONFIRMAÇÕES E ESTADOS (branch `worktree-ux-pr3-textos-estados`, sobre os PRs 34 e 35; sem merge nem deploy)

- **Mudanças:** confirmação antes de revogar acesso/convite, rejeitar solicitação, desativar congregação, cancelar tarefa, excluir rascunho e cancelar envios (`components/ui/confirm-button.tsx`); acessos de membros por nome; rótulos em português (`domain/care-labels.ts`); o que falta para salvar rascunho; aviso com rascunhos desativados; falha do serviço de envio não esconde mais Campanhas e Modelos; erro da Inteligência com saída. Sem API, RLS, migration ou flag.
- **Verificado:** typecheck, lint e Vitest (376 passam, 2 pulados; só `connect-ai.integration` falha neste Windows); diálogos e envio de formulário conferidos no navegador com backend sintético; sem rolagem lateral nem violação axe nas telas medidas. E2E atualizados para o passo de confirmação, a validar no CI.
- **Próximo:** campanha em quatro etapas.

## 2026-12-16 · UX PR 2: ROLAGEM LATERAL E RASCUNHO DESATUALIZADO (branch `worktree-ux-fase2-correcoes`, sobre `worktree-ux-fase1-auditoria`; sem push, deploy ou merge)

- **Mudanças:** revisão/autorização de campanha bloqueadas com edição não salva (`src/domain/campaign-form.ts`); rolagem lateral corrigida em Pessoas, Automações e Campanhas; perfil do destinatário sem quebra. Sem API, RLS, migration ou flag.
- **Verificado:** typecheck e lint ok; Vitest 370 passam, 2 pulados, falha só `connect-ai.integration` (servidor Flask sintético não sobe neste Windows, já registrado antes); capturas em `docs/evidence/ux-fase1/after/`. E2E de campanhas não executado (sem Supabase local).
- **Próximo:** PR 3 (textos, confirmações e estados), conforme `docs/design/ux-fase1-auditoria.md`.

## 2026-12-15 · DESEMPENHO E ESPERA DE CARREGAMENTO (branch `worktree-perf-loading-salmo23`, base 88262ed; sem push, deploy ou merge)

- **Escopo:** só rotas de gestor/membro e esperas. Nenhum arquivo de Evolution/WhatsApp tocado (sem interseção com `feature/whatsapp-evolution-pilot`). Sem mudança de RLS, auth, permissões ou banco.
- **Servidor (menos rodadas em série, mesmas consultas):** `requirePilotSession` e `getMemberCommunityContext` buscam o aceite legal em paralelo com a sessão e decidem na mesma ordem (`enforceLegalAcceptance` em `legal/acceptance.ts`); `getAreaContext` traz a consulta de administrador de plataforma na mesma rodada (`context.canAdminister`; `AreaShell` só consulta sozinho se o campo faltar); `/area` roda tour e trabalho do dia juntos; Cuidado junta as jornadas personalizadas à primeira rodada; Pessoas roda link de cadastro e arquivados junto das congregações. `legal-gate.test.ts` agora exige `enforceLegalAcceptance` nas portas.
- **Esperas:** `area/loading.tsx` -> `AreaRouteLoading` (cliente, escolhe título/formato por `usePathname`) -> `AreaLoadingShell` com as classes reais do shell (sidebar no desktop, cabeçalho e barra inferior no celular). Novos `loading.tsx` em `/platform`, `/f/[slug]`, `/convite/[token]`, `/aceite`, `/meus-dados` e `error.tsx` na raiz. Pulso por opacidade, desligado com `prefers-reduced-motion`. Atenção: páginas com `loading.tsx` que chamam `redirect()` passam a redirecionar no cliente (200 + redirect), não 307.
- **Robustez:** `src/lib/supabase/fetch-timeout.ts` (15 s só em `/rest/v1/`, nunca em `/auth/v1/`, estouro vira 504 sem retry) em `createClient` e `dataClientFor`; `SlowLoadingNotice` avisa aos 10 s com "Recarregar a página". Não aplicado ao proxy (timeout lá deslogaria).
- **Medição:** backend Supabase **sintético** (`scripts/perf/`), 60 ms por chamada. `/area` 626 -> 424 ms, Cuidado 596 -> 426, Comunidade 363 -> 234. Detalhes, limites e como repetir em `docs/evidence/perf-loading/README.md`. Não houve medição com dados reais.
- **Testes:** lint, tsc, build ok; Vitest 363 passam (exceto `connect-ai.integration`, falha de base no Windows); Playwright mobile-navigation, dashboard, design-system, access-central, scripture: 45 passam; `access-central` teve 1-2 falhas de compilação a frio do dev server na rodada combinada e passa 10/10 isolado. Sem Supabase local, os fluxos autenticados reais não foram exercitados (só o backend sintético).
- **Não feito / próximos passos:** medir em staging com dados reais; shell persistente em layout (hoje cada página monta seu `AreaShell`, então a barra lateral real é trocada pelo esqueleto); segundo `auth.getUser()` por requisição (proxy + página) só cai com `getClaims()`, que muda a semântica de revogação, então ficou fora; `staleTimes`/cache de cliente ficou fora por risco de dado velho.

## 2026-12-15 · CENTRAL DE ACESSO + rebase (branch `design/salmo23-unslop`; sem push, deploy ou merge)

- **Rebase:** a branch foi reaplicada sobre `origin/release/salmo23-v1` (3689d17), sem conflitos. Nenhum upstream configurado de propósito.
- **Rotas:** `/` agora é a central (`src/app/page.tsx`, `central.css`); a landing comercial foi movida **sem alteração de conteúdo** para `/igrejas` (`git mv`), com metadados explícitos (mesmo título e descrição de antes, canonical `/igrejas`) e logo apontando para `/igrejas`. `/` é dinâmica (lê cookies e query); `/igrejas` é estática.
- **Acesso:** "Acessar minha comunidade" -> `/login?next=%2Fcomunidade` (destino já aceito pelo `safeNextPath`); "Acessar minha igreja" -> `/login`, que decide como sempre; "Conhecer" -> `/igrejas`. Nenhum fluxo de auth novo, nenhuma mudança em login, proxy, RLS, API ou banco. Autenticado em `/` é redirecionado por `signedInHome()` (`src/lib/signed-in-home.ts`), com a mesma ordem do login (plataforma, gestão, comunidade), só no servidor e com RLS; qualquer falha mostra a central.
- **Campanhas:** `/?utm_*`, `gclid`, `fbclid`, `ref` etc. redirecionam para `/igrejas` com todos os parâmetros (`landing-campaign.ts`). **Links externos antigos para `/` sem parâmetro agora caem na central**; ajustar anúncios/QR que apontavam para a landing para `/igrejas`.
- **Testes:** novos `tests/access-central.spec.ts` (destinos, campanha, SEO, 5 larguras, fontes carregadas, alvos 44 px), `landing-campaign.test.ts`, `signed-in-home.test.ts`; `flow.spec.ts` só trocou `/` por `/igrejas` (mesmas asserções). Passam: lint, tsc, build, Vitest 353 (exceto `connect-ai.integration`, falha de base no Windows), Playwright 49 (central, dashboard, mobile-navigation, design-system, scripture). `flow.spec.ts:10` (selectOption da demo) falha também sem estas mudanças. Redirecionamento de autenticado só tem teste unitário (sem Supabase local).
- **Evidências:** `docs/evidence/salmo23-unslop/after/` (central e `/igrejas` em 360/390/768/1024/1440, sem overflow).

## 2026-12-15 · REDESIGN SALMO23 (direção C) · branch `design/salmo23-unslop`, base `origin/release/salmo23-v1` (b56bedd); sem push, deploy ou merge

- **Entrega:** Geist (interface) + Fraunces (editorial) autohospedadas (`@fontsource-variable/*`, OFL), token `--gold-ink` #7A5F28, linha dourada (`journey-thread.tsx`), Visão geral do gestor reorganizada ("Acompanhar hoje" + indicadores em lista), Home do membro com saudação por horário + data, versículo como único bloco escuro. Camada `src/app/salmo23-refresh.css` (carregada por último); as famílias antigas (Georgia/Arial) foram trocadas por `var(--font-ui)` nas folhas de estilo exceto `landing.css` (a landing segue em Georgia/Arial, protegida por `.l23`). `DESIGN.md` atualizado.
- **Dados:** `DashboardWork.userId` (opcional) só rotula "Você" no responsável; sem mudança de consulta, API, RLS, migration ou regra. Responsável de outra pessoa aparece como "Com responsável" (o nome não está disponível no dashboard); sem responsável aparece em destaque.
- **Testes:** `tsc` ok; `next build` ok; Vitest 343 ok (falha só `connect-ai.integration`, que já falha neste Windows); Playwright fixtures (dashboard, mobile-navigation, design-system, scripture, prototype) ok. Falham **sem** esta mudança também: `flow.spec.ts:10` e `member-experience-02-visual.spec.ts` (`.community-button`). Specs de auth (precisam de Supabase) não rodaram; neles só troquei `Olá, Visitante` por `(Bom dia|Boa tarde|Boa noite), Visitante`. Atenção: rodar Playwright regrava PNGs rastreados em `docs/evidence/` e `docs/screenshots/`; reverter com `git checkout --`.
- **Evidências:** `docs/evidence/salmo23-unslop/{before,after}` (360/390/768/1024/1440, sem overflow horizontal, `metrics.json`; `capture.mjs` reproduz contra `npm run dev`). Proposta A/B/C em `docs/design/proposals/`.
- **Pendências:** validar telas autenticadas com dados reais após a integração; nomes de responsáveis no dashboard exigem leitura nova (revisão de segurança); Home do membro sem "próximos encontros" e "jornada do membro" porque não há dados reais para elas; Bíblia (botão Favorito) e páginas de login/cadastro só herdaram a tipografia. Integração futura: rebase sobre `release/salmo23-v1` quando o PR #28 fechar (os arquivos tocados são CSS, `area-dashboard.tsx`, `community-home-view.tsx`, `daily-scripture-card.tsx`, `layout.tsx`, `area-dashboard.ts`).

## SALMO23 — Member Experience 04C: Open Scripture

Branch `feature/member-daily-scripture`, PR #27. BLIVRE `porbr2018` was selected from the official eBible.org product metadata and exact USFM package notice under CC BY 3.0 BR; the package requires attribution and permits commercial storage/display/sharing. The UI displays linked rights attribution and includes it in copy/share. Evidence and the PDF metadata discrepancy are documented in `docs/scripture/open-scripture-integration.md`. NVI remains blocked pending signed rights; no NVI text or Bible Edge source code is included.

The independent importer now accepts pinned eBible USFM ZIP and the restricted Bible Edge SQL format, uses a translation code and explicit scoped rights record, verifies source/proof SHA-256 and expected catalog totals, is dry-run by default, and applies atomically/idempotently only with explicit flags. Official BLIVRE dry-run: 66 books, 1,189 chapters, 31,100 text-bearing verses; the source explicitly lacks Marcos 5:19 and Atos 28:29. The package is not committed or imported in any remote database. CI downloads the pinned package into its disposable Supabase stack, imports/activates only for that ephemeral job, validates SQL counts, then runs authenticated reader/search/favorite/copy and responsive screenshots. Production feature flags remain off by default.

The member reader now selects approved translations from RLS, shows attribution, preserves translation during search/navigation, and saves favorites by member/organization through the existing secured RPC. No new service, database or external request per member was added. Local checks: Python importer 7/7, Vitest 72 files / 338 tests, typecheck, lint, Next production build, Playwright 4/4 synthetic tests (the real licensed E2E is intentionally CI-only), and dry-run all passed. Local DB integration is unavailable because Docker/Supabase CLI are absent; disposable SQL/E2E and screenshots are pending CI. No remote migration, production deploy, merge, or PR #24 change.

## SALMO23 — Member Experience 04B: NVI Scripture Integration

Implementação em andamento na branch `feature/member-daily-scripture`, PR #27, sobre o commit de referência `25bb37652311b443dc3943b1267abeaac9664f45`. A experiência P1 autenticada `/comunidade/biblia` consulta catálogo por provider Supabase/RLS: seletor de testamento/livro/capítulo, leitura do capítulo, navegação anterior/seguinte, busca por referência e favoritos privados por identidade canônica. A Home oferece acesso ao leitor e ao card com atalho de capítulo; a feature exige flags e metadados de licença no servidor e permanece fechada por padrão.

O repositório Bible Edge foi analisado sem incorporar código ou conteúdo. ISC se aplica ao código declarado; não foi encontrada autorização de direitos para textos NVI. Referências e procedimento estão em `docs/scripture/nvi-licensing-and-import.md`. Importador independente `scripts/import_scripture_seed.py` aceita somente o formato conhecido, exige prova documental e JSON externo aprovado com permissões expressas para comércio, armazenamento, exibição, cópia e compartilhamento; faz dry-run por padrão, valida SHA-256, integridade, duplicidades e só aplica via `psql --single-transaction`. A inspeção estrutural do candidato identificou 2 testamentos, 66 livros, 1.187 capítulos e 31.062 referências; nenhum verso foi importado. A feature permanece desligada até autorização assinada e homologação.

Migration `20261223130000_scripture_catalog.sql` registra origem/hash/licença e permissões por escopo, índices e RPC de favoritos. `supabase/tests/member_daily_scripture.sql` cobre isolamento entre membros/organizações. Fixtures de interface são explicitamente sintéticas, sem texto bíblico real. Capturas: `docs/evidence/member-experience-04b/`. Ambiente local sem Docker/Supabase CLI; execução SQL ocorre no job isolado do CI.

Validação local desta entrega: importador (5 testes), Vitest (72 arquivos, 338 testes), typecheck, lint, build e E2E Playwright (4 testes) passaram; `git diff --check` passou. Atualizar este handoff após CI remoto e commits. Sem migration remota, merge ou deploy.

## SALMO23 — Member Experience 04: Daily Scripture

Branch `feature/member-daily-scripture`, criada de `origin/main` (`23fbc9f`) em worktree isolado; branch comercial `feature/evolution-commercial-integration` e PR #24 não foram alterados. O P0 adiciona card premium na Home autenticada, saudação já existente, referência e tradução identificada, compartilhar/copy com fallback, data estável de São Paulo, cache em memória por tradução/data e estados de preparação/indisponibilidade. A feature exige `MEMBER_DAILY_SCRIPTURE_ENABLED=true` e `SCRIPTURE_TRANSLATION_CODE` server-side, ambos não configurados nesta entrega.

O provider `ScriptureProvider`/`SupabaseScriptureProvider` consulta a sessão SSR/RLS existente. Migration `20261223130000_scripture_catalog.sql` prepara traduções com metadados de licença, livros/capítulos/versículos e favoritos com isolamento por identidade canônica + acesso ativo. Não há conteúdo bíblico, livro seed ou tradução no repositório. A P1 ainda não tem interface de navegação/busca/favoritos; o contrato de referência e armazenamento estão preparados.

Análise Bible Edge: `package.json` declara ISC para o código, mas não há licença separada que comprove direito comercial dos textos NVI; `seed/data.sql` tem 31.062 linhas NVI. `npm audit --omit=dev` reportou 8 advisories runtime (incluindo dois críticos em dependências Fastify/JWT). Nenhum código, texto, seed ou dado derivado foi copiado. A feature permanece fechada até prova comercial documentada.

Validação local nesta branch: `npm run typecheck`, `npm run lint -- --no-warn-ignored`, `npm test -- --maxWorkers=4` (72 arquivos/338 testes), `npm run test:e2e -- tests/member-daily-scripture.spec.ts --workers=1` (2/2), `npm run build` e `git diff --check` passaram. A inspeção manual via `playwright-cli` confirmou ausência de overflow em desktop e 320 px, sem erros/avisos de console; capturas em `docs/evidence/member-experience-04/`. Teste SQL de RLS/favoritos foi adicionado ao CI, ainda não executado localmente porque Docker e Supabase CLI não estão instalados.

Sem migration remota, produção ou merge. A criação do PR acionou o check automático Vercel; o conector disponível não localizou o projeto/deployment para cancelamento direto. `vercel.json` agora desativa deployments para `feature/member-daily-scripture`, sem alterar a regra de `main`; conferir o check do PR após este commit para confirmar que nenhum preview novo inicia. PR #27 permanece draft.

## Agente anterior
Codex (GPT-6), 2026-12-13.

## Commit de referência
Branch `feature/evolution-commercial-integration`, baseada no SHA aprovado
`782af73dc0b7189fb324c4637d9b219a0dc500c6`.

## Última entrega
Fundação multi-tenant: seleção explícita de provedor na Central; operações resolvem provedor
persistido após escopo de organização; webhooks Meta/Evolution separados; flags comerciais
Evolution desligadas por padrão. Decisão e contratos: ADR 0016. Schema existente reutilizado;
nenhuma migration adicionada.

## Testes aprovados localmente
- `pnpm exec tsc --noEmit` — passou.
- `pnpm exec eslint .` — passou.
- `pnpm exec vitest run` — 70 arquivos, 329 testes passaram.
- `pnpm exec next build` — passou.
- `/tmp/salmo23-evolution-backend-py315/bin/python -m pytest -c backend/pyproject.toml backend/tests -q` — passou; casos que exigem PostgreSQL descartável foram ignorados localmente (sem Docker/DSN).
- Pytest focado de provedores/Central/Cloud/Evolution — passou.
- `ruff check backend` — passou.
- `mypy --config-file backend/pyproject.toml backend/app` — passou (43 arquivos).
- `git diff --check` — passou.
- Playwright `tests/design-system.spec.ts` — 12/13 passaram localmente; seis checks de abas/teclado/pareamento passaram após atualizar a fixture. O teste de rotas a 320 px expirou navegando a `/visual-test/jornadas` (ERR_ABORTED no dev server antes da asserção).

`npm ci` não pôde ser executado: npm não está instalado neste host. `pnpm` foi usado sem
alteração do lockfile. A inspeção visual Playwright CLI não completou: canal msedge ausente;
instalador de Edge exige sudo bloqueado por `no-new-privileges`; Firefox/Chromium baixados não
iniciaram neste host. Playwright de integração do Communication Center depende da stack
Supabase sintética, indisponível localmente; os testes relacionados passam no CI.

## Decisões e limites
- Credenciais ficam no servidor; seleções persistidas são vinculadas a canal e organização.
- Meta, Cloud outbox/worker e campanhas existentes permanecem intactos.
- Sem envio real, dados reais, VPS, migration remota ou merge. O PR acionou um preview Vercel automático, concluído antes de ser possível cancelá-lo; a API conectada não localizou o deployment para cancelamento. `vercel.json` agora desativa deploys automáticos desta branch para evitar novos previews. Nenhum deploy de produção foi solicitado.
- Imagem Evolution v2.3.8 pinada por digest no exemplo privado. Aviso visível a administradores
e revisão da licença/termos/dependências são pré-requisitos de ativação comercial.

## Arquivos prioritários
`backend/app/application/whatsapp_channels.py`,
`backend/app/infrastructure/whatsapp_providers/__init__.py`,
`backend/app/presentation/whatsapp_channels.py`, Central em `src/components/communication-center/`,
ADR 0016 e `deploy/evolution/`.

## Próxima ação
O primeiro CI falhou em `auth-stack-smoke`: a fixture não implementava `providers()` e um locator usava o rótulo antigo. Ambos corrigidos no commit seguinte; acompanhar novo `auth-stack-smoke` e CI completo antes de declarar verde. Fase 02: QR real, reconexão/status, pausa/limites e adapter
do outbox, com revisão de segurança/operação.

## Correção do CI — semântica do resolvedor
No run `49142491644`, 34 testes passaram e dois falharam porque mantinham o contrato do antigo
provedor global. Com resolução por canal persistido, um canal Evolution sem provider habilitado
deve lançar `ProviderDisabled` (HTTP 503) e nunca cair para Mock. A simulação tem contrato
distinto: canais reais lançam `ChannelProviderMismatch` (HTTP 409) antes de resolver transporte.
Foram adicionados testes HTTP para ambos os status, cobertura SQL para resolução desabilitada e
para resolver que tenta rotular Mock como Evolution. Em qualquer falha, nenhuma mensagem Mock é
enviada. No run `49150708340`, os testes não chegaram a executar: Supabase descartável não iniciou
por colisão de porta host `54324`; quality, isolated-sql e infrastructure passaram. O novo SHA
deve ser acompanhado até todos os quatro jobs passarem.

## Auditoria de paridade
Matriz documentada em `docs/audits/2026-12-13-communication-homologation-production-parity.md`.
O código aponta `KOINON_WHATSAPP_CENTER_UI_ENABLED` como gate da entrada/rota da nova Central;
`KOINON_AI_CONNECT_ENABLED` mostra Connect na sidebar e está forçado `false` pelo preflight de
produção. Os valores efetivos de homologação/produção não foram consultados. A auditoria também
registra que planos não implementam entitlements de módulos, que desligar IA não desliga o Connect
determinístico, e que UI Center, backend, schema e provedor têm dependências separadas.

## Bloqueios
Browser CLI do host não consegue iniciar browser instalado; sem VPS nem perfil pessoal. Os testes
PostgreSQL de isolamento/RLS precisam da stack descartável do CI.

## Fase 02 — conexão Evolution real (em andamento)

Base de trabalho: SHA `23fa9eab6ef83d22f0a981320b8bdd03e746432e`, PR #24 draft. Mudanças locais
acrescentam QR Evolution transitório, polling status, número conectado, reconexão/desconexão,
pausa operacional atômica, flags seguras no perfil opt-in WA-LAB e migration aditiva para número
e pause. O `ChannelService` e ledger/idempotência existentes continuam a autorizar envio; Cloud
outbox/campanhas não foram alterados. Webhooks da Meta e Evolution continuam independentes.

Runbook manual novo: `docs/operations/wa02-evolution-real-homologation.md`. Stack `deploy/evolution`
usa imagem Evolution, Redis e PostgreSQL com digests, sem portas publicadas, redes privadas para
dados, saída Evolution separada com requisito de firewall; rollback não remove volumes. Perfil
real de HML mantém Mock e simulação false na API e web; seletor global fica só por compatibilidade
e não escolhe canal. Connect AI permanece inalterado.

Validação local concluída: pytest backend inteiro passou nos testes executáveis; os testes que
precisam da stack PostgreSQL foram ignorados porque Docker não está instalado. Ruff e mypy
passaram. `pnpm run typecheck`, ESLint (focos alterados), Vitest focado da Central (33/33) e
`pnpm run build` passaram. Vitest completo teve 69/70 arquivos e 327 testes aprovados, 2 skip e
1 suíte falhou ao iniciar o servidor Flask sintético na janela fixa de 5 s; a sonda manual
do mesmo fixture alcançou `/health/live` em 200 após cerca de 4,5 s. Não houve falha nos
módulos WhatsApp. Playwright
`tests/design-system.spec.ts` passou 13/13, incluindo teclado, mobile 320/390, desktop 1440 e
diálogo; `tests/mobile-navigation.spec.ts` passou o pareamento mobile. A jornada inteira da
Central/Mock foi pulada por falta das envs/stack Supabase sintética. Compose YAML, scripts Bash,
Python de política e `git diff --check` foram validados localmente.

Docker não existe neste host; migrations/RLS/PostgreSQL e política de infraestrutura ficam para
os jobs do CI. Pareamento/envio real continuam pendentes do operador; nenhuma migration remota,
VPS, Supabase remoto, merge ou deploy foi executado.


## Correção de migration — CI Fase 02
O run `49165039032` confirmou que Auth/PostgreSQL descartáveis falharam antes dos testes: a migration Evolution usava versão já ocupada por `manager_congregations`, causando duplicate key em `schema_migrations`. Renomeada aditivamente para `20261224120000_whatsapp_evolution_connection.sql`; referências no runbook e design foram atualizadas. Aguardando CI do novo SHA. Nenhuma migration foi executada remotamente.

O run `49165788701` passou em `quality`, `isolated-sql` e `infrastructure`. Após corrigir a colisão, `auth-stack-smoke` aplicou migrations e concluiu o seed; falhou no teste SQL de reconciliação porque o cenário reservava uma mensagem após marcar o canal como `failed`. A guarda nova rejeita esse envio sem canal conectado. Ajustado o teste para afirmar essa rejeição e criar a mensagem travada em um canal substituto explicitamente conectado, mantendo a verificação de reconciliação para `delivery_unknown`. Novo run aguardado.

No run `49166603149`, o único job falho (8 casos) foi a suite sintética PX 05: o diálogo usa o contrato `refresh` para polling (`POST /refresh`), mas o fixture contabilizava apenas `get`, enquanto seu `refresh` retornava imediatamente sem instrumentação. Alinhado o adapter fake para que `get` e `refresh` compartilhem o polling controlado; contadores, delays, cancelamento e estados seguem exercitados. São testes sem WhatsApp real. Novo CI em andamento.

No run `49168248677`, fixture alinhada e 23 de 26 casos PX 05 passaram. Os 3 restantes codificavam contratos antigos (poll a cada 3 s, texto “Código expirado.” e >50 chamadas); a implementação vigente usa intervalo de 6 s, mensagem explicativa de QR expirado e máximo de 50 consultas em cinco minutos. Atualizadas as expectativas para estes limites, sem reduzir a cobertura funcional.

No run `49169198747`, fixture instrumentada, as migrations, testes SQL, suites anteriores do Playwright e os outros três jobs passaram. A suite de pareamento ficou em 24/26: duas asserções ainda esperavam o rótulo antigo `Expira em…`, embora a interface informe `Esta tela ocultará o QR Code em…`. Atualizadas ambas as localizações para o texto vigente, mantendo a prova do temporizador. O teste do limite máximo também passou (exatamente 50 consultas). Novo CI aguardado.

O run `49170195706` passou na suite de pareamento e nas demais etapas anteriores; os testes PostgreSQL do WhatsApp revelaram oito expectativas antigas. Os cenários de reserva agora conectam explicitamente canais antes de iniciar mensagens (o gate exige `connected`); o caso Evolution sem provider confirma `ProviderDisabled` em `disconnect` e mantém o último estado remoto, conforme o teste unitário e o contrato fail-closed do commit `5914e6c`. Também corrigido o destructuring de dois tenants num teste. Novo CI em andamento.

## Fase 02B — compatibilidade do runtime Evolution

Base local: `3ba6ebeed63aaa995c648f3774f25f7661101e55`, PR #24 / branch `feature/evolution-commercial-integration`.

O Compose omite `CONFIG_SESSION_PHONE_VERSION` (removida antes da imagem 2.3.8), define `TELEMETRY_ENABLED=false`, corrige `DATABASE_SAVE_MESSAGE_UPDATE` e explicita a política de retenção de mensagens, updates, contatos, chats, histórico e labels como desligada. PostgreSQL mantém registros de instância; volume `evolution_instances` preserva os arquivos em `/evolution/instances`; Redis não é fonte de sessão. A raiz da Evolution continua read-only; a preparação de runtime do Prisma grava em volumes restritos `/evolution/prisma` e `/evolution/node_modules/.prisma`, exigidos por `db:deploy` e `prisma generate` reais. Sessões seguem em `/evolution/instances`; `/tmp` é tmpfs. Postgres usa volumes e tmpfs explícitos. Digest e isolamento de rede seguem fixados; WA-LAB não foi ligado.

`deploy/evolution/ci-smoke.sh` inicia os serviços Evolution 2.3.8, PostgreSQL e Redis reais, com rede de egress interna temporária e segredos sintéticos. Verifica saúde, volumes/sessão após recriação, sem portas, rootfs, capabilities, telemetria e flags de armazenamento; não pareia telefone nem envia mensagem. Foi incluído no job CI `evolution-runtime`. Runbook inclui geração local segura das credenciais e `docker compose config --quiet` para evitar renderizar segredos.

Docker/WSL não está disponível neste host; a validação de runtime usa o job real do GitHub Actions. Commits locais foram revisados e enviados sem force push à branch existente, e a descrição do PR #24 permanece em draft. O CI dos SHAs `e8d8df0`, `f7c0266`, `1aa8030` e `f765c2e` passou em `quality` e `isolated-sql`; os smokes Evolution identificaram configuração de tmpfs, troca de UID no Redis e escrita do Prisma no rootfs. O SHA `858f4fc` adicionou logs sintéticos redigidos; seu run ainda estava em execução na revisão. O SHA `f3a0810` montou os diretórios exigidos por `db:deploy` e `prisma generate`; a Evolution então subiu, mas a healthcheck de `/` falhou por consultar versão WhatsApp Web externa em rede CI isolada. A sonda em `/instance/fetchInstances` respondeu 500 porque não enviava `Origin`; o commit seguinte enviou a origem exata já configurada sem afrouxar CORS. O run completo `49286106968`, no SHA de runtime `b627cc5`, passou os cinco jobs. Uma falha intermediária do smoke era apenas a asserção que procurava tmpfs em `Mounts`; corrigida para consultar `HostConfig.Tmpfs` e testar escrita efetiva. Evolution, PostgreSQL e Redis reais ficaram saudáveis; a sonda autenticada retornou 200 e a persistência passou após recriação. O smoke não tem egress externo e não prova conectividade ao WhatsApp Web. Nenhuma pareação ou mensagem foi realizada. Nenhum deploy, merge, acesso à VPS, pareamento, envio, WA-LAB, migration remota ou alteração do Supabase remoto foi executada.

## Commercial Communication Center — campaign drafts and release readiness

Current work is on `feature/evolution-commercial-integration` / PR #24. The Communication Center is canonical at `/area/comunicacao`; `/area/comunicacao/central` redirects there. UI visibility (`KOINON_WHATSAPP_CENTER_UI_ENABLED`), draft creation (`KOINON_WHATSAPP_CAMPAIGN_DRAFTS_ENABLED`), explicit send authorization (`KOINON_WHATSAPP_CAMPAIGN_AUTHORIZATION_ENABLED`) and the worker dispatcher (`KOINON_EVOLUTION_CAMPAIGNS_ENABLED` plus outbound/pilot gates) are separate controls. CI enables authorization only for an isolated synthetic test; homologation and production examples leave it off.

Migration `20261227120000_whatsapp_campaign_drafts.sql` stores manager-owned drafts outside the outbox. Saving or editing a draft cannot enqueue messages. Review recalculates eligibility; authorization requires explicit confirmation, rechecks eligibility, and atomically creates the campaign/outbox, then persists schedule instant and timezone. Evolution pilot, outbound, channel, organization, consent and worker gates remain in force. The migration has not been applied remotely.

The campaign UI provides provider selection, recipient search/filter/multi-select, all-by-filter, message/template composition, preview/review, schedule, draft edit/delete, history and pause/cancel controls. CI now includes authenticated synthetic draft tests, an isolated scheduled authorization journey, SQL/RLS checks, asynchronous fake-provider smoke and real Docker Compose overlay smoke. Screenshot artifacts are `campaign-center-desktop.png` and `campaign-center-mobile.png` from the authenticated Playwright job.

For approved homologation-only commands and rollback, see `docs/operations/communication-campaign-release.md`. Never deploy/merge, apply remote migrations, pair a real phone or send real messages without separate authorization. Host-local Docker is unavailable; the Docker integration proof must come from the CI `infrastructure`/campaign runtime job. A full local Vitest attempt had one intermittent Flask-fixture startup failure in `connect-ai.integration.test.ts`; rerun that file and inspect the GitHub CI before reporting green.

CI run 49418607181 applied the migration then stopped at the existing identity FK-count assertion: campaign authorization adds one validated canonical FK. Updated the expected count and explanation from 33 to 34. Its separate infrastructure job was still running during review; rerun full CI after the fix to validate WhatsApp SQL, authenticated Playwright, Docker overlay and async provider smoke.

CI run 49419285091 then reached `whatsapp_messaging.sql` and caught an invalid draft-review fixture: its selected synthetic person shared a phone with another row, so the secure eligibility check correctly excluded it. Changed the fixture to the unique synthetic recipient and set its `comunicados` consent explicitly. Focused PostgreSQL execution remains for the next CI; no policy was weakened.

CI run 49420502226 passed migration/SQL and reached the authenticated campaign draft flow. Playwright failed only because its empty-history assertion scoped to the header row rather than the history section content. The locator now checks the containing campaign-history section; rerun authenticated browser CI and verify screenshots.

Follow-up: the campaign history test supports empty history by scoping to the card containing its heading. The beta-manager test checks the safe fallback to the manager's authorized organization and confirms the alpha draft is absent. The disposable schedule fixture grants its current CI role membership in `koinon_whatsapp_gateway`; no application grant changed. The schedule login allows 20 seconds for the local stack (CI #345 passed the authorized synthetic schedule). The six-tab keyboard test now uses the last tab for both End and ArrowLeft wrap and checks six roving-tabindex values. Playwright clears `test-results` on each invocation, so campaign desktop/mobile captures are copied to durable `px-audit/campaigns` immediately after their suite.
## Salmo23 — logout do painel administrativo
- A sidebar de `/platform` mostra o e-mail canônico do administrador e a função "Administrador da plataforma", com ação "Sair da conta" reutilizando `LogoutButton` e o Server Action `signOut` existente (Supabase/Firebase e limpeza de cookies).
- O teste `tests/px06-access.spec.ts` cobre logout, bloqueio de rota após logout, histórico do navegador, novo login e visibilidade móvel. Sem mudanças em usuários, permissões, migrations, Supabase ou deploy.
- Validação local neste worktree: `npm ci`, `npm run typecheck`, `npm run lint -- --no-warn-ignored` e os testes focados de autenticação/autorização passaram. `npm run test:e2e -- tests/px06-access.spec.ts --workers=1` foi executado, mas os 7 testes foram ignorados porque Docker e a pilha Supabase sintética não estão disponíveis neste ambiente. O job `auth-stack-smoke` do CI prepara a pilha e deve validar o teste novo.
Follow-up: campaign tests now cover empty history, beta-to-alpha tenant fallback, synthetic schedule authorization, and the full six-tab keyboard cycle. CI #346 passed these campaign/schedule/keyboard journeys, then failed `px05-central-disabled`: `reuseExistingServer` reused a Next dev server started by the prior keyboard suite with the Communication Center flag enabled. The workflow now stops and verifies the old Next process is gone before launching the flag-off test, preserving that test and its assertions. Campaign desktop/mobile screenshots are copied into persistent `px-audit/campaigns` before later Playwright invocations clear `test-results`. Rerun full CI after this isolation fix.

## Revisão em andamento — integração local dos PRs #46 e #47

A branch local `codex/automation-pr47-current` integra o redesign do PR #47 sobre o fluxo semanal do #46; as branches originais e o PR #47 remoto seguem intactos. A resolução preserva `FlowPanel`, consulta semanal com filtro de arquivados, guarda de pausa/estado e notices explícitos da Central atual da main. As telas de congregações, membros, cuidado e jornadas receberam as mudanças visuais compatíveis do #47. A navegação conserva fechamento de menu ao trocar rota e o acesso de gestão de congregações, enquanto usa os novos grupos e rótulos do redesign.

Validação local focada nessa integração: `npm ci --ignore-scripts --no-audit --no-fund` concluiu; `npm run typecheck` passou; os testes focados `flow-weekly`, `first-steps`, `care-workspace` e `care-legacy-board` passaram (28/28) após corrigir cartão que mostrava prioridade média sem tarefa pendente; ESLint focado nos componentes/rotas alterados e `git diff --check` passaram. A integração ainda é local e não foi publicada.

No PR #46, a cabeça `7a9c5fd` acrescenta casts explícitos às chamadas do teste SQL cross-tenant após a correção do filtro de arquivados. Os cinco jobs do run `50341770326` passaram (`quality`, `isolated-sql`, `infrastructure`, compatibilidade Evolution e `auth-stack-smoke`); main e cabeça continuam em `9c2b51c` e `7a9c5fd`. O PR foi marcado pronto para revisão; o GitHub informa mergeable, embora `mergeStateStatus` ainda apareça `UNSTABLE` e a lista inclua uma execução push duplicada cancelada. Não foram executados migrations hospedados, mudanças de flags, envio real ou alteração de VPS/produção.

## Falha de CI #47 — confirmação de revogação

No run `50350669809` (commit `123a253`), o `auth-stack-smoke` expirou em `tests/member-experience-auth.spec.ts:76` esperando o diálogo de confirmação. O contexto/captura confirma que o cenário chegou ao fim da jornada de aprovação e falhou somente ao procurar o botão de confirmação. A comparação com `origin/main` mostrou a regressão: `MembersView` havia trocado `ConfirmButton` pelo envio direto do formulário para revogar acesso; a expectativa Playwright permanece correta. A rejeição de solicitação também havia perdido o mesmo controle. Ambos os botões agora usam `ConfirmButton` e submissão pelo `formId`, mantendo a ação de servidor somente após confirmação. Nenhum timeout ou teste foi enfraquecido.

Validação local da correção: typecheck, ESLint em `src/components/members-view.tsx`, `git diff --check` e teste semanal focado (`src/lib/flow-weekly.test.ts`, 3/3) passaram. O novo CI deverá confirmar auth-stack-smoke e a integração pg_cron → outbox → worker Evolution com provider falso; ainda sem merge, deploy, migrations hospedadas ou envio real.

O CI `50361011062` confirmou a correção original: `tests/member-experience-auth.spec.ts` passou em 39,3 s no commit `5b0f199`, sem alterar timeout/expectativa. O mesmo run parou depois em `member-experience-02-visual.spec.ts:33`: o redesign força duas colunas até 480 px, enquanto `body.style.zoom=200%` reduz o container para 163 px sem alterar a media query; a captura mostra o shell móvel e a leitura de `scrollWidth` local reproduziu 458 px físicos. Ajustado o atalho com container query: abaixo de 220 px de espaço interno, usa uma coluna; os layouts normais 320/390/1280 mantêm suas colunas e não têm overflow. O teste Playwright visual exato passou localmente após o ajuste. Neste run, `Validate weekly Flow campaign claim in disposable Supabase` passou, mas a prova assíncrona worker/outbox foi pulada por causa da falha posterior; o novo CI precisa concluir sem falhas para confirmar a sequência até o worker falso.

No retry `50365006650` (`bd62479`), `isolated-sql`, qualidade e compatibilidade Evolution passaram. O teste que originalmente expirava também passou; `auth-stack-smoke` parou num teste antigo de estado vazio do gestor: esperava “Nenhuma pessoa cadastrada”, embora o `PeoplePanel` redesignado apresente “Sua comunidade começa aqui” e o botão “Cadastrar a primeira pessoa”. Atualizei a expectativa para verificar o título e a ação reais do estado vazio; isso mantém a cobertura e não altera a interface. A falha impediu a etapa assíncrona do worker, então a ponte pg_cron → outbox → worker ainda não está comprovada por este run. Run aguardando a conclusão de `infrastructure` antes de nova tentativa focada.
