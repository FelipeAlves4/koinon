# Referência: DeskcommCRM x Salmo23 (rotina semanal com Evolution)

Análise de 2026-12-18, somente leitura. O repositório `melgarafael/DeskcommCRM` (branch `main`, licença MIT) foi lido pela API do GitHub; nada foi clonado, instalado ou executado, e nada foi tocado na VPS, na produção ou em flags. Caminhos do Deskcomm são relativos à raiz dele; os do Salmo23, à raiz deste repositório (branch `feat/interface-acolhedora`, base `0cb2a10`).

## 1. O que o aviso "Simulação manual" significa

- O aviso (antes global, no topo de `/area/automacoes`) vale **só** para as quatro automações antigas: novo visitante, novo membro, data programada e tarefa próxima. Elas gravam `communication_outbox.provider = 'simulado'` (`flow_enqueue`, migration `20261204184811`) e **nenhum worker as envia**. O botão "Executar simulação" chama `simulate_flow_messages` → `flow_simulate`, que marca como `simulada` as mensagens `simulado` **de toda a organização** (migration `20261229133000`).
- A rotina semanal **não** passa por isso. `flow_prepare_weekly_due` (migration `20261229140000`, pg_cron a cada minuto) cria campanha e linhas de outbox com `provider = 'evolution'`, e o claim e o worker Evolution existentes fazem o envio.
- A confusão vinha de dois pontos: (a) `save_weekly_flow_automation` grava `provider = 'simulado'` na automação semanal, e a tela mostrava "Provedor configurado: Simulado" para ela; (b) o status `aceita`, que o worker Evolution grava, não existia em `flowStatuses`. A mensagem aceita ficava com selo sem texto e fora de todos os contadores.
- Lacuna residual (não corrigida): as automações antigas nunca enviam de verdade. A tela agora diz isso, mas o produto ainda não tem caminho real para elas.

## 2. Comparação por tema

Classificação: **Já temos**, **Adaptação pequena** (cabe em um PR focado), **Trabalho futuro**.

### Automações: gatilho, condição, ação

| Ideia do Deskcomm | Arquivos Deskcomm | Salmo23 hoje | Classe |
|---|---|---|---|
| Motor QUANDO/SE/ENTÃO sobre `event_log`, com ações registradas (`registerAction`) | `lib/automation/engine.ts`, `conditions.ts`, `actions/*` | Gatilho fixo por tipo, sem condições nem ações plugáveis (`src/lib/flow.ts`, RPCs `save_flow_automation`) | Trabalho futuro. É um produto inteiro; fora do MVP de igreja. |
| Resultado da ação derivado do estado real da mensagem (`success`/`postponed`/`failed`), nunca "sucesso" por não ter lançado exceção | `lib/automation/desfecho-do-envio.ts` | Estados da outbox (`aceita`, `resultado_incerto`) e `communication_delivery_attempts` | Já temos o conceito. A tela passou a mostrar todos os estados (esta branch). |
| Guardas de contato (bloqueado, sem consentimento) reavaliadas no envio | `lib/automation/guarda-do-contato.ts` | `whatsapp_audience` e `channel_message_begin` revalidam consentimento, telefone e opt-out | Já temos |

### Filas, agendamento, duplicidade, pausa, histórico

| Ideia | Arquivos Deskcomm | Salmo23 hoje | Classe |
|---|---|---|---|
| Uma linha por ocorrência (`unique (agendamento_id, prevista_para)`) | `supabase/migrations/20261124235548_9473_repeticao_mensagens_agendadas.sql` | Chave única `organization_id + idempotency_key` com hash de automação + ocorrência + pessoa; campanha com UUID determinístico | Já temos |
| Claim com carimbo para não perder o job para outro worker | `lib/agent-engine/queue/claim.ts`, `app/api/v1/cron/mensagens-agendadas/route.ts` (`claimed_until`) | `evolution_campaign_claim_serialized` + `channel_message_begin` | Já temos |
| Adiamento com motivo visível ("fora da janela", "limite diário"), em vez de silêncio | `lib/automation/engine.ts` (`registrarAdiamento`), `janela-do-canal.ts`, `throttle.ts` | Se o canal está desconectado, pausado ou fora do piloto, `flow_prepare_weekly_due` faz `continue` **sem registrar nada e sem avançar `next_run_at`** | **Adaptação pequena** (item 1 das recomendações) |
| Ocorrência atrasada não dispara (varredura só age na hora marcada do fuso) | `lib/automation/cron-de-data.ts` (`eHoraDaVarredura`) | Não há limite de atraso: com `next_run_at` no passado a rotina dispara quando o canal volta, mesmo dias depois | **Adaptação pequena** (item 2) |
| Intervalo mínimo por contato | `lib/automation/limite-por-contato.ts` | Não existe. Semanal já tem uma ocorrência por semana | Trabalho futuro |
| Espaçamento e jitter entre envios, limite diário por número | `lib/automation/throttle.ts` (1200 ms + jitter, teto diário) | Limites do worker Evolution e do piloto (até 20 destinatários) | Já temos, com outro desenho |
| Aviso na Central quando o envio falha, agrupado por janela de 15 min | `desfecho-do-envio.ts` (`avisarEnvioQueFalhou`) | Falha só aparece no Histórico | Trabalho futuro |
| Pausa por regra ativa/inativa, cancelando pendências | `automation_rules.is_active` | `set_flow_automation_active` cancela pendências e pausa a campanha | Já temos |
| Histórico por execução com batimento (`last_seen_at`) | migration `20261205011229_9646_...` | `communication_delivery_attempts` e aba Histórico | Já temos |

### WhatsApp: WAHA x Evolution

| Tema | Deskcomm | Salmo23 |
|---|---|---|
| Provedor | WAHA (gateway HTTP, engine NOWEB, pareamento por QR) e Meta Cloud (`lib/channels/adapters/waha.ts`, `meta-cloud.ts`) | Evolution 2.3.8 e Meta Cloud (`backend/app`, ADR `0016`). O valor `waha` só existe como rótulo/constraint, sem adaptador |
| Entrada de eventos | Webhooks `app/api/v1/webhooks/waha/*` com token por canal | Sem webhook público; reconciliação por consulta (decisão registrada no HANDOFF) |
| ID da mensagem | O WAHA não devolve id próprio no envio; o webhook grava a linha (NOWEB e WEBJS diferem no formato) | Evolution devolve id; estados `aceita` → `enviada` → `entregue` |
| Conclusão | **Não trocar o provedor.** A diferença útil é o aprendizado: *aceita pelo gateway não é entregue* e o ack vem depois, por webhook | Já refletido em `aceita`, `resultado_incerto` e "Aceita não é entrega" em `src/domain/whatsapp.ts` |

### Aniversário e recorrência (verificado no código)

- **Deskcomm implementa os dois.** Aniversário: coluna gerada `contacts.birthday_md` (migration `20260914220000_0252_aniversario_do_contato.sql`), cron horário `app/api/v1/cron/contact-birthdays/route.ts` que age às 9h do fuso da organização, `lib/automation/aniversario-do-contato.ts` (`dias_antecedencia`, 29/02 respondido pelo dia 28 em ano não bissexto), trava por contato + regra + **ano do aniversário celebrado** no `event_log`. Recorrência: `mensagens_agendadas` com `diaria`/`semanal`/`quinzenal`/`mensal`/`anual`/`a_cada_n_dias` e fim opcional, e `gatilho-de-agenda.ts` (dia da semana e hora).
- **Salmo23 não tem aniversário nem recorrência além do "semanal".** Não há coluna de nascimento em `people`; existe apenas o modelo de mensagem "Aniversário" em `src/lib/message-templates.ts` e a migration `20261204120000`. Também não há gatilho de aniversário. `docs/product/weekly-verse-automation-mvp.md` já registra isso.

### Interface: enviada, agendada, falhou, simulada

| Ideia | Deskcomm | Salmo23 |
|---|---|---|
| Nunca mostrar sucesso sem ler o estado real | `desfecho-do-envio.ts` | **Feito nesta branch**: `aceita` e `lida` rotulados, "aceita" não conta como entrega, e cada mensagem indica se é simulação ou Evolution |
| Aviso de escopo | Mensagens de falha traduzidas por código (`frases-de-falha`) | Aviso de topo reescrito por tipo de automação (esta branch) |
| Mostrar o motivo de uma ocorrência pulada | Run `postponed` com `reason` | Não existe (itens 1 e 2) |

## 3. Menor caminho para testar a rotina semanal com Evolution

Não executado por este agente; são passos para o operador.

1. **Pré-requisitos fora do código**: as migrations `20261229130000`, `20261229133000` e `20261229140000` aplicadas no banco do teste (nenhuma foi aplicada em ambiente hospedado); `pg_cron` disponível nesse banco; o código do PR #46/#47 implantado; canal Evolution conectado e piloto autorizado. O HANDOFF registra que o piloto do runbook vence em **2026-12-22**.
2. **Flags**: `KOINON_EVOLUTION_CAMPAIGNS_ENABLED`, `KOINON_EVOLUTION_COMMERCIAL_ENABLED`, `WHATSAPP_OUTBOUND_ENABLED` e o dispatch do worker. Ligar só por decisão explícita do operador.
3. **Teste mínimo**: uma rotina com **um** destinatário (o próprio número do operador, com consentimento WhatsApp), agendada para 10 a 15 minutos à frente em horário de Brasília. Esperado: campanha criada pelo tick do pg_cron, uma linha de outbox `pendente` → `processando` → `aceita`, uma tentativa em Histórico, e a mensagem no aparelho.
4. **Segunda ocorrência**: confirmar que `next_run_at` avançou 7 dias e que nenhuma segunda mensagem sai no mesmo dia.
5. **Desconexão**: antes do passo 3, desconectar o canal de propósito e confirmar o comportamento atual (a rotina fica parada e **sem registro**). É o motivo dos itens 1 e 2 abaixo.

## 4. Recomendações, em ordem

1. **Registrar ocorrência pulada** (feito na branch `fix/flow-weekly-occurrence-results`, migration `20261229150000`; ver `weekly-verse-automation-mvp.md`): quando `flow_prepare_weekly_due` pular por canal desconectado, pausado, piloto desligado ou modelo inativo, gravar uma tentativa/auditoria com o motivo e mostrar "Não saiu: canal desconectado" no Histórico. Inspiração: `registrarAdiamento` e `fraseDaFalhaDeCanal`, só como ideia.
2. **Limite de atraso da ocorrência** (feito na mesma branch, tolerância de 1 hora): se `now() - next_run_at` passar de, por exemplo, 2 horas, pular a ocorrência com motivo e avançar `next_run_at`, em vez de enviar o "versículo de domingo" na quarta.
3. **Aniversário** (trabalho futuro, depende de produto): `birth_date` em `people` (dado pessoal: passa por `koinon-security`), gatilho `aniversario` com hora local da igreja, chave de idempotência com o **ano celebrado**, regra de 29/02. O desenho do Deskcomm (`aniversario-do-contato.ts`) é a melhor referência; reimplementar em SQL/pg_cron, sem copiar.
4. **Recorrência além da semanal** (trabalho futuro): só se a igreja pedir (quinzenal, mensal).
5. **Aviso de falha na Central** (trabalho futuro): agrupar falhas de um mesmo canal numa janela, como o Deskcomm faz.
6. **Não recomendado**: motor genérico de regras, WAHA e IA nas automações.

## 5. Licença e avisos

- O Deskcomm é **MIT**, Copyright (c) 2026 Rafael Melgaço. Ideias e padrões de desenho não exigem aviso. **Copiar código** (arquivo ou parte substancial) exige manter o aviso de copyright e o texto da licença MIT, por exemplo em um `THIRD-PARTY-NOTICES.md` mais um comentário de cabeçalho no arquivo.
- Recomendação: **não copiar código**. Os arquivos úteis são TypeScript para PostgREST e `event_log`, acoplados a módulos do Deskcomm (`@/lib/agenda/fuso`, `gatilho-de-data-do-funil`, `supabase/pagina`). O Salmo23 faz isso em SQL com pg_cron.
- Dependências do Deskcomm (`package.json`) não foram auditadas uma a uma. Se algum código for trazido, conferir a licença de cada pacote que ele importe, incluindo transitivas, com uma ferramenta de licenças (`license-checker` ou equivalente) em checkout descartável. Este trabalho **não trouxe nenhuma dependência nem código do Deskcomm** para o Salmo23.
- Os arquivos lidos foram tratados como dados; nenhuma instrução neles foi seguida.
