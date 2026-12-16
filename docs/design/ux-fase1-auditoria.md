# UX fase 1 · auditoria de gestor, membro, administrador e campanhas

Base: `main` @ `167441f` (PRs #24 e #33 incluídos). Branch `worktree-ux-fase1-auditoria`. Complementa `product-experience-backlog.md`; não repete o que lá está resolvido.

## Método e limites

- 24 telas autenticadas em 320, 360, 390, 768, 1024 e 1440 px, com `next dev` sobre backend **sintético** (`scripts/ux/audit-backend.mjs`). Evidências: `docs/evidence/ux-fase1/before/` (imagens em 320, 390 e 1440 e `metrics.json`).
- Reproduzir: `node scripts/ux/audit-app.mjs` e, noutro terminal, `node scripts/ux/audit-capture.mjs <pasta>`.
- O backend sintético **não prova** RLS, autorização nem desempenho real. A Central recebe listas vazias; o painel de inteligência da plataforma cai no estado de erro por falta de fixture.
- Não feito: aparelho físico, leitor de tela, zoom real, medição de desempenho (ver `docs/evidence/perf-loading/` e PX 05), estados de sucesso com escrita (o backend é somente leitura).
- Axe (390 e 1440): sem violações em gestor e admin; no membro, contraste do avatar da igreja e rótulo acessível diferente do texto visível.

Severidade: P1 atrapalha uma tarefa real · P2 inconsistência relevante · P3 acabamento. **M** = medido ou visto na captura; **C** = lido no código.

## Segurança de uso (campanhas)

| ID | Sev. | Achado | Base |
|---|---|---|---|
| U-01 | P1 | "Revisar destinatários" revisa o rascunho **salvo**, não o que está na tela. Editar mensagem, público ou agenda sem salvar e revisar mostra contagem e texto antigos; o painel mostra a agenda **da tela**. Com a autorização ligada, pode enviar agora o que a tela diz estar agendado. Hoje latente onde a autorização está desligada | C: `communication-center/campaigns.tsx` (`review`, `authorize`) |
| U-02 | P2 | "Excluir rascunho" e "Cancelar itens pendentes" não pedem confirmação; a falha da exclusão é ignorada | C: mesmo arquivo |

## Responsividade

| ID | Sev. | Achado | Base |
|---|---|---|---|
| U-03 | P1 | Rolagem lateral: Automações (320–390), Pessoas (320 e 768, `select` de congregação com nome longo), Campanhas (320) | M |
| U-04 | P1 | Lista de destinatários quebra o perfil no meio da palavra ("visita/nte", "membr/o") | M: `campanhas-390.jpg` |
| U-05 | P1 | Plataforma no celular: cabeçalho, navegação e conta ocupam cerca de 340 px; a navegação corta "Acessos" sem sinalizar | M: `admin-*-320.jpg` |
| U-06 | P2 | Central: só 3 das 6 abas aparecem em 390, sem indício claro de que há mais | M |
| U-07 | P2 | Tabela de igrejas rola na horizontal dentro do cartão no celular, sem virar lista | M: `admin-igrejas-320.jpg` |

## Hierarquia, excesso e cliques

| ID | Sev. | Achado | Base |
|---|---|---|---|
| U-08 | P1 | Visão geral do gestor tem cerca de 3,6 mil px a 390; "Minhas prioridades" fica depois de acesso rápido e da lista de pessoas | M |
| U-09 | P2 | Cuidado: formulário de inserção e quatro filtros antes do primeiro cartão (cartão a cerca de 1000 px) | M |
| U-10 | P2 | Central: cinco botões repetem as abas antes do conteúdo | M |
| U-11 | P2 | Campanhas: formulário único longo (cerca de 2,8 mil px a 390) com "Salvar" desativado sem explicar por quê | M, C |
| U-12 | P2 | Automações e Pessoas gastam a primeira dobra com título editorial, texto e quatro indicadores (zerados em Automações) | M |

## Navegação e componentes

| ID | Sev. | Achado | Base |
|---|---|---|---|
| U-13 | P1 | **Relatórios e Configurações não existem**: só o aviso "Disponibilidade controlada", sem item de menu. Melhorá-los é criar funcionalidade, o que pede decisão de produto | M, C |
| U-14 | P1 | "Acessos de membros" lista acessos ativos e revogados por fragmentos de UUID; não dá para saber quem será revogado | M, C: `area/membros/page.tsx` |
| U-15 | P2 | "Desativar" congregação tem aparência de ação principal | M |
| U-16 | P2 | Valores crus na tela: "contato pendente", "pendente · prioridade media", selo "Media" sem acento; "dados reais da fila" e "nesta sprint" em Automações | M, C |
| U-17 | P2 | Cada página monta o próprio `AreaShell`; na troca de página a moldura vira esqueleto e é remontada | C |
| U-18 | P3 | "Cancelar" de tarefa com alvo abaixo de 44 px | M |

## Estados

| Estado | Situação |
|---|---|
| Carregamento | Coberto pelo PR #33 (esqueletos por rota, aviso de lentidão). Não refeito aqui |
| Erro | U-19 (P1, M): com o serviço Flask fora, a Central inteira vira um cartão de erro, inclusive Campanhas e Modelos, que vêm do Supabase. U-20 (P2, C): o erro da Inteligência perde a navegação (`platform/intelligence/error.tsx`) |
| Vazio | Bons em jornada, automações e Central. Relatórios e Configurações são vazios permanentes (U-13) |
| Sucesso | Não exercitado. Vários formulários usam `?status=ok` com texto genérico ("Alteração confirmada") |

## Desempenho (oportunidades, não medidas nesta fase)

1. `getAreaContext` faz as consultas do painel (contagens, jornadas, pessoas recentes) em **toda** página de `/area`, mesmo em Comunicação ou Avisos. Separar o contexto do shell dos dados do painel.
2. Comunicação busca modelos antes das outras sete consultas; podem correr juntas.
3. `people` para destinatários carrega até 1000 registros para mostrar 100.

## Shell persistente: viável, com condições

Layouts do App Router não renderizam de novo na navegação e não recebem `searchParams`; hoje a organização vem de `?org=`. Desenho possível:

- o `area/layout.tsx` carrega uma vez os vínculos (todas as organizações e papéis) e renderiza o shell cliente;
- o shell escolhe a organização ativa com `useSearchParams` e o módulo com `usePathname`, só entre os vínculos recebidos;
- cada página continua chamando `getAreaContext` e o banco continua aplicando RLS. O menu nunca é autorização.

Condições: o menu pode ficar desatualizado depois de revogar ou mudar um vínculo, até recarregar (as páginas continuam recusando); troca de igreja deve ser testada com duas organizações; `/area/loading.tsx` passa a cobrir só o conteúdo. Merece PR próprio, depois de separar o contexto (desempenho 1).

## Campanhas: por que aparecem desativadas

Camadas independentes, todas `false` por padrão:

| Camada | Onde | Sintoma quando desligada |
|---|---|---|
| `KOINON_WHATSAPP_CENTER_UI_ENABLED` | web | Sem Central; só a tela antiga de modelos |
| `KOINON_WHATSAPP_CAMPAIGN_DRAFTS_ENABLED` | web | Aba Campanhas **sem formulário e sem explicação** |
| `KOINON_WHATSAPP_CAMPAIGN_AUTHORIZATION_ENABLED` | web | Faixa "autorização desativada"; revisar funciona, enviar não |
| `KOINON_WHATSAPP_CONNECTIONS_ENABLED`, `KOINON_EVOLUTION_ENABLED`, `KOINON_EVOLUTION_COMMERCIAL_ENABLED` | API e worker | Sem conexão Evolution |
| `KOINON_EVOLUTION_CAMPAIGNS_ENABLED`, `WHATSAPP_OUTBOUND_ENABLED`, worker e scheduler | API e worker | Nada é despachado |
| Migrations até `20261229120000` | Supabase | RPCs ausentes |
| Linha de piloto da organização e destinatários permitidos | banco | Reserva recusada |
| Canal conectado e não pausado; consentimento | banco | Sem elegíveis ou recusa |

**Causa provável em produção (C):** `docker-compose.production.yml` entrega ao `frontend` só o `frontend.env` e um bloco `environment` que **não** inclui as três flags web. `deploy/env/production.env.example` as lista como se valessem, e `frontend.env.example` não as traz; o overlay de campanhas cobre API e worker, não o `frontend`. Definir as flags só em `production.env` não tem efeito na tela. O ambiente real não foi consultado; pode já haver ajuste manual no `frontend.env`. Homologação define as flags nos overlays (`compose.wa-lab.yaml`, `compose.wa-campaigns.yaml`), com autorização `false`.

Ativação controlada (não executada; exige autorização explícita): seguir `deploy/production/evolution-campaigns.md`, incluindo os bloqueios ali listados (firewall de saída, retenção de conteúdo, piloto auditado), e antes disso corrigir U-01.

## Fluxo de quatro etapas: recomendado

Mensagem → Destinatários → Agendamento → Revisão, sobre as ações já existentes, sem migration:

- o rascunho é salvo pelo botão ou ao pedir a revisão (o banco não precisa aceitar rascunho incompleto), e revisa-se sempre o salvo, o que mantém U-01 resolvido;
- Revisão chama `review_whatsapp_campaign_draft` e autorizar continua exigindo confirmação explícita;
- consentimento, limites, idempotência (`authorization_key`, `source_draft_id`) e cancelamento permanecem no banco;
- com a autorização desligada, a etapa 4 diz o que falta.

## PRs propostos

1. Esta auditoria e as ferramentas de captura.
2. Rolagem lateral, lista de destinatários e rascunho desatualizado (U-01, U-03, U-04).
3. Textos, confirmações e estados (U-02, U-11 parcial, U-14 a U-16, U-18 a U-20).
4. Campanhas em quatro etapas (U-10, U-11).
5. Visão geral e Cuidado no celular (U-08, U-09, U-12).
6. Plataforma no celular e abas (U-05 a U-07).
7. Contexto leve e shell persistente (U-17, desempenho).

Relatórios e Configurações (U-13) ficam fora até haver definição do que devem mostrar.

## Depois do PR 2 (U-01, U-03, U-04)

- U-01: "Revisar destinatários" e a confirmação ficam indisponíveis enquanto houver edição não salva. Coberto por `src/domain/campaign-form.test.ts`, verificado no navegador com o backend sintético e acrescentado a `tests/communication-campaigns.spec.ts` (esse E2E só roda no CI; não foi executado aqui).
- U-03: sem rolagem lateral em Pessoas, Automações e Campanhas nas seis larguras.
- U-04: o perfil do destinatário não quebra mais no meio da palavra.
- Capturas: `docs/evidence/ux-fase1/after/` (mesmos nomes de `before/`).
