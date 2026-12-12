# Product Experience 03 · Workspace, navegação e Mobile First

Branch `launch/product-experience-03`, de `launch/product-experience-02` @ `0e04dc6`. Só frontend e experiência: sem mudança em backend Flask, RLS, migrations, autenticação, autorização, consentimento, `ChannelService`, provedores ou feature flags (a Connect aparece no menu apenas quando a flag `KOINON_AI_CONNECT_ENABLED` que já existia está ligada; o shell só passou a ler essa flag). Evolution segue desligada. Sem PR, merge ou deploy.

## O que foi feito

| Bloco | Mudança | Arquivos principais |
|---|---|---|
| A · Navegação | Barra inferior com **Início, Pessoas, Cuidado e Mais**. O Mais abre o menu completo (todos os módulos, Connect quando habilitada, organização, conta, sair) como folha inferior, reutilizando o mesmo `Dialog` Radix do shell. O botão de menu do cabeçalho some no celular (um menu só). Foco volta ao Mais ao fechar. Demo: 4 destinos + Mais (antes `slice(0,5)` escondia seções); cabeçalho do demo compacto, com "Restaurar dados" visível de novo | `area-shell-client.tsx`, `area-shell.tsx`, `demo-app.tsx`, `design-system.css` |
| B · Dashboard | Composição própria no celular: indicadores compactos (o ímpar ocupa a linha), acessos rápidos em grade de 44 px, painéis e itens mais curtos; link de item com área de 44 px por padding e margem negativa (sem esticar a lista) | `area/dashboard.css` |
| C · Cuidado | Celular: seis botões de etapa com contagem + lista vertical da etapa escolhida + seletor de etapa no próprio cartão; indicadores, taxa e filtros abaixo da lista; cartões em duas colunas de informação, sem truncar nome. Desktop: quadro de seis colunas intacto | `care-legacy-board.tsx`, `design-system.css` |
| D · Perfil | Barra de seções **fixa no topo** (1 toque para qualquer seção, âncoras e links profundos preservados), espaçamento compacto | `area/pessoas/people.css` |
| E · Pareamento | Folha inferior no celular (≤ 600 px): QR menor e ação principal fixa no rodapé, "Concluir pareamento simulado" primeiro | `connections.tsx`, `central.css` |
| F · Administração | Proteções de largura (`min-width: 0`, quebra de palavra, tabela rolando na própria região com nome e foco) | `design-system.css`, `platform/acessos/page.tsx` |
| Acessibilidade tocada | Demo: `h3` → `h2` nas colunas do Kanban (heading-order) e região rolável focável na tabela de simulações | `sections.tsx`, `globals.css` |
| Jornadas personalizadas | Botões Lista/Quadro e nome da pessoa com 44 px no celular (achado do teste novo na visão personalizada) | `area/jornadas/journeys.css` |

## Decisões de navegação
- **4 destinos + Mais, não 5.** A hipótese de cinco falhou: a 320 px cada item tem 64 px e "Comunicação" em 12 px não cabe sem abreviar ou cortar. Comunicação fica a dois toques (Mais → Comunicação), como Jornadas, Automações e Connect.
- **Nada novo foi inventado.** Relatórios, Agenda e Configurações não estão no menu: são telas "Disponibilidade controlada" (sem função) e já não estavam na barra lateral. Não foram apresentadas como funcionais.
- **Um menu só no celular.** O Mais substitui o botão do cabeçalho; os testes existentes que clicavam "Abrir navegação" passaram a clicar "Mais".
- **Perfil: seção fixa em vez de "uma por vez".** Abas reais trocariam semântica e links profundos e exigiriam estado cliente ou colapso por JS (risco de salto de layout na hidratação). A barra fixa dá o mesmo acesso em um toque, sem esconder informação. Colapsáveis/uma-seção ficam como opção para PX 04 se a rolagem ainda incomodar.
- **Cuidado: mesma fonte de dados.** A lista do celular é o mesmo `filtered` e a mesma ação `moveCareJourney` do quadro; só há um estado novo (`mobileStage`) e um grupo de botões que o CSS esconde no desktop. Não há renderização dupla desktop/celular.

## Métricas (mesmo teste, dados e CI; antes = run da PX 02 `48468378836`, depois = run `48540541247`)

Rotas `/area/*` autenticadas (11 rotas), método da PX 02 inalterado.

| Métrica | Antes | Depois |
|---|---|---|
| Alvos ≥ 44 px a 320 px | 100% (146/146) | **100% (152/152)** |
| Alvos ≥ 44 px a 390 px | 100% (147/147) | **100% (153/153)** |
| Campos < 16 px (celular) | 0 | 0 |
| Textos < 12 px (390) | 10 | 10 |
| Textos < 14 px (390) | 195/379 | **206 (de ~380)** (subiu: a barra, os botões de etapa e a grade dos cartões somam rótulos de 12–13 px) |
| Rolagem lateral em `/area` (320/390/1440) | nenhuma | nenhuma |
| `platform-acessos` a 390 px | **rolagem lateral** | **sem rolagem** (320, 360, 390, 430, 768, 1024, 1440: nenhuma) |
| Alvos ≥ 44 px, `/platform/*` a 320–430 px | 86,8% (390) | 90% em `platform-acessos` (9/10); demais rotas só medidas a 390 e 1440 (86,8% a 390, igual ao antes) |
| Altura da página a 390 px, Cuidado (legado) | n/d (não registrada antes) | 1505 px |
| Altura a 390 px, Perfil | ~2900 px (PX 01) | 2677 px (**−8%**) |
| Altura a 390 px, Visão geral | 2417 px (fixture) | 2081 px (fixture, **−14%**; no CI com dados 2416 px) |
| Primeira ação, Cuidado a 390 px | botão "Nova tarefa" em ~200 px; primeira linha operacional do quadro abaixo da dobra | botão de etapa em 362 px, primeiro cartão em 484 px (**< 500 px** com o estado do CI) |
| Primeira ação, Visão geral a 390 px | acessos rápidos em ~700 px | ~700 px (no CI com dados; **não melhorou**; no fixture a grade ficou acima da dobra) |
| Barra de seções do Perfil | no fluxo, some ao rolar | **fixa no topo** (`stickyTop = 0` após rolar 1200 px, a 320 e 390) |
| Toques até módulo prioritário | Visão geral/Pessoas/Cuidado: 1; Comunicação: 2 (menu do cabeçalho) | Visão geral/Pessoas/Cuidado: 1; Comunicação, Jornadas, Automações, Connect: 2 |
| Toques até seção do Perfil | rolar até achar ou 1 toque na barra, que saía da tela | 1 toque, barra sempre visível |
| Etapas do Cuidado | 6 colunas com rolagem lateral | 6 botões, todos visíveis, 1 toque cada; sem rolagem lateral |
| axe (fixtures/demo) | 2 achados (`heading-order` no Kanban do demo; `scrollable-region-focusable` na tabela do demo) | corrigidos no código; **axe não foi reexecutado** nas rotas depois das mudanças (a execução local usa um script fora do repositório) |

Limites das métricas: o "antes" das alturas e das primeiras ações vem de medidas pontuais (PX 01, fixture) porque a PX 02 não as registrava; a coluna "depois" tem sonda própria (`first`, `scrollH`). A comparação de altura da Visão geral mistura fixture e CI e deve ser lida só como ordem de grandeza. A meta de 95% foi mantida em 100% sem mudar o método.

## Testes
| Verificação | Resultado |
|---|---|
| `tsc --noEmit`, `eslint src tests` | limpos |
| Vitest | 190 passaram, 2 skip; só `connect-ai.integration.test.ts` falha localmente por falta do Python de teste (passa no CI: 192 passaram) |
| `npm run build` | ok |
| Playwright novo `tests/mobile-navigation.spec.ts` (16) | passaram no CI: barra a 320/390 (3 links + Mais, alvos ≥ 44 px, sem estouro), abrir/fechar Mais, devolução de foco, estado ativo, conteúdo não encoberto, alvos ≥ 95% na Visão geral e no Cuidado, etapas do Cuidado no celular, Kanban desktop com 6 colunas e sem botões de etapa, pareamento a 360×640 (ação principal visível, ≥ 44 px, foco volta), demo (Mais, Configurações, Restaurar dados, sem estouro) |
| Playwright existente | `design-system.spec.ts` (13), `communication-center.spec.ts` (jornada de 18 passos), autenticação, `phase03b3-auth.spec.ts`, `product-evolution-shell.spec.ts`, Firebase UI: passaram (testes que clicavam "Abrir navegação" foram atualizados para "Mais", não desativados) |
| CI | **quatro jobs verdes** no run `48540541247` |

## Capturas e inspeção
Artefato: `px-audit-authenticated` (run `48540541247`; 14 dias). No repositório: `docs/evidence/product-experience-03/{before,after,fixtures}` e os JSONs.
**Inspecionei:** Cuidado 390 (legado), Perfil 390, menu Mais 390 (autenticado, com Connect), `platform-acessos` 390, e localmente (fixtures) Visão geral, Cuidado desktop e celular, pareamento 360×640, demo gestor/admin com Mais. Não inspecionei uma a uma as demais larguras; elas só passaram pelas métricas.

## Problemas resolvidos
PX-007 (demo alcança todas as seções), PX-009 (pareamento em folha inferior), PX-015 (cabeçalho do demo compacto), PX-022 (Cuidado sem rolagem lateral), PX-023 (Perfil: seções em 1 toque; **altura só −8%**), PX-024 (barra com Mais), PX-026 (overflow de `platform-acessos`). Densidade da Visão geral: melhor no fixture, **sem ganho comprovado na posição da primeira ação com dados reais**.

## Regressões e limitações
- Textos < 14 px aumentaram (206 vs 195): rótulos novos de 12–13 px (barra, botões de etapa). Não reduzi fontes para caber; a diretriz "operacional ≥ 14 px" segue pendente (PX 05).
- **A causa exata do overflow de `platform-acessos` não foi reproduzida localmente** (exige login de administrador). A correção foi defensiva (largura mínima, quebra de palavra, região rolável) e **confirmada pela medida no CI** nas sete larguras; não sei qual elemento era o culpado. A sonda agora registra `overflowCulprits`.
- **Pareamento autenticado não foi capturado no CI:** a conexão sintética já estava pareada pelo setup e o botão "Parear" não existe nesse estado. A folha inferior foi validada por Playwright no fixture (360×640) e por captura local; não há captura autenticada.
- **Jornadas personalizadas (visão padrão do Cuidado quando há jornada publicada):** continua com formulário de inserção antes do quadro e quadro empilhado; só ganharam alvos de 44 px. Não recebeu composição própria; fica para PX 04.
- Perfil ainda é longo (2677 px a 390 px) e a posição da primeira ação da Visão geral não mudou com dados reais.
- Estado do menu em teclado virtual aberto e `visualViewport`: **não testado** (só em aparelho).
- Sem teste em aparelho real. O zoom automático do iOS segue **não comprovado**. Roteiro: [mobile-device-test-script.md](mobile-device-test-script.md).
- Achado de processo: a auditoria autenticada passou a levar ~4 min; ela tem timeout por página e grava métricas em etapas.

## Critérios de aceite (comprovado / não comprovado)
Comprovados por teste automatizado ou medida: barra e Mais completos a 320/390; módulos prioritários em até 2 toques; Cuidado sem rolagem lateral; seções do Perfil em 1 toque com barra fixa; overflow de `platform-acessos` corrigido; PX 02 preservada (100% dos alvos, campos 16 px); quatro jobs verdes; nenhuma alteração de produção.
**Não comprovados:** teste em aparelho real (iOS/Android), teclado virtual, safe areas físicas, melhor organização percebida da Visão geral com dados reais, redução relevante da rolagem do Perfil, axe nas rotas depois das mudanças, captura autenticada do pareamento.

## Recomendação
**GO para PX 04** (formulários e fluxos), com estas entradas: teste em aparelho real (AUD-02) antes de afirmar iOS/teclado, jornadas personalizadas do Cuidado no celular, tamanho do Perfil (colapsáveis ou uma seção por vez), posição da primeira ação da Visão geral e reexecução do axe. Não iniciada.
