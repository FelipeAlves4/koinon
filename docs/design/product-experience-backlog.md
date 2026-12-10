# Product Experience · Matriz de problemas e backlog

Origem: [product-experience-01-audit.md](product-experience-01-audit.md). Evidências em `docs/evidence/product-experience-01/` (`metrics-lab.json`, `axe.json`, imagens).

**Severidade (critério fixo):** P0 impede uma operação crítica · P1 problema relevante de usabilidade, acessibilidade ou responsividade em fluxo real · P2 inconsistência importante de design/experiência · P3 acabamento. **Confiança:** *Confirmado* (medido/visto), *Provável* (inferido de código ou medida, sem teste em aparelho), *A verificar*. Não há nota numérica.

Nenhum P0 foi encontrado **nas telas efetivamente inspecionadas**. Isso não cobre as telas autenticadas reais (AUD-01).

| ID | Módulo · Rota | Descrição e evidência | Viewport | Impacto | Sev. | Conf. | Causa provável | Correção proposta | Critério de aceite | Fase |
|---|---|---|---|---|---|---|---|---|---|---|
| PX-001 | Demo Admin · `/demo/admin` | Rolagem horizontal; `div.search-field`/`input.field` com 431 px em 320 px. `metrics-lab.json`, `demo-admin-320.jpg` | 320, 360, 390 | Conteúdo cortado, gesto lateral indesejado | P1 | Confirmado | Largura mínima do campo de busca sem `min-width:0` | Campo `width:100%` com `min-width:0` | `hOverflow=false` de 320 a 1440 | PX 03 |
| PX-002 | Central · abas | A 4ª aba (Atividade) corta em 390 e some em 320, sem indicação de rolagem. `cc-3-criada-390.jpg` | ≤ 430 | Aba escondida, funcionalidade invisível | P1 | Confirmado | Lista de abas rolável sem affordance | Abas que cabem (rótulos curtos/ícone) ou fade + rolagem para a ativa | As 4 abas alcançáveis e visíveis ou sinalizadas a 320 px | PX 03 |
| PX-003 | Global · botões e campos | Botão `sm` 34 px; `md` 43 px; campos 39 px; Cuidado demo 56/61 e Comunicação 46/53 alvos < 44 px a 390 px. `metrics-lab.json` | ≤ 430 | Erro de toque; difícil com uma mão e para quem tem pouca destreza | P1 | Confirmado | Alturas fixas no `Button` e em `.field/.select` | `md` 44 px, `sm` 40 px (44 em `pointer:coarse`), campos 44 px | ≥ 95% dos alvos ≥ 44 px a 390 px nas rotas críticas | PX 02 |
| PX-004 | Global · campos | Fontes de campos 14 px (11 px nos selects do topo do demo). Em iOS provoca zoom ao focar. Ver `j-visitante-*.jpg` | ≤ 430 | Salto de zoom no cadastro rápido | P1 | Provável (sem iOS real) | `font:inherit` com corpo 14 px | `font-size:16px` em campos com `pointer:coarse` | Teste em aparelho iOS sem zoom ao focar | PX 02 |
| PX-005 | Comunicação · `.table-wrap` | axe `scrollable-region-focusable`: região rolável não focável por teclado. `axe.json` | todas | Usuário de teclado não rola a tabela | P1 | Confirmado (automático) | Contêiner `overflow:auto` sem `tabindex` | `tabindex=0`, `role=region` e rótulo | axe sem o achado | PX 05 |
| PX-006 | Cuidado · Kanban | axe `heading-order`: `h3` das colunas sem `h2` anterior. `axe.json` | todas | Navegação por títulos confusa | P2 | Confirmado (automático) | Hierarquia pulada | Ajustar nível dos títulos | axe sem o achado | PX 05 |
| PX-007 | Demo · menu inferior | 5 de 17 seções no menu inferior (`nav.slice(0,5)`) e barra lateral oculta; demais só por URL | ≤ 760 | Seções inalcançáveis no celular (só demo) | P1 | Provável (código + capturas) | Fatiamento fixo | Menu "Mais" ou sidebar em gaveta | Todas as seções alcançáveis por toque | PX 03 |
| PX-008 | Cadastro de visitante | Do painel, "Novo visitante" leva à lista; precisa novo toque para abrir o formulário (4 interações). 7 campos, diálogo rola em 390×700. E-mail/telefone sem `inputmode`/`autocomplete`. `j-visitante-*.jpg` | ≤ 430 | Lentidão em jornada de culto | P2 | Confirmado | CTA como link de rota | CTA abre o formulário; campos mínimos (nome, telefone) e demais recolhidos; `inputmode`/`autocomplete` | Visitante salvo em ≤ 3 interações, 2 campos obrigatórios visíveis | PX 04 |
| PX-009 | Central · diálogo de pareamento | A 320×568 o diálogo rola e o QR fica cortado; ações abaixo da dobra. `cc-4-pareamento-320.jpg` | 320 | Menos clareza no passo principal | P2 | Confirmado | Altura fixa de conteúdo + texto longo | Folha inferior no mobile, texto curto, QR primeiro | Ação principal visível sem rolar a 360×640 | PX 03 |
| PX-010 | Central · foco | Ao fechar o diálogo o foco vai ao título da página, não ao botão "Parar". Medido no fixture | todas | Perda de contexto para teclado/leitor | P2 | Confirmado (fixture) | Disparador desmontado ao recarregar | Devolver foco ao disparador (ou ao cartão do canal) | Foco no disparador após Esc | PX 05 |
| PX-011 | Central · botões do diálogo | Botões de 34 px (Novo pareamento, Concluir, Fechar) | todas | Alvo pequeno em ação central | P2 | Confirmado | `Button size=sm` | Resolvido por PX-003 | 44 px | PX 02 |
| PX-012 | Comunicação · seleção de destinatários | 30 caixas 13×21 px (abaixo de 24 px) | ≤ 430 | Erro de toque, WCAG 2.5.8 | P1 | A verificar (o rótulo pode ampliar a área) | Checkbox nativo sem área ampliada | Rótulo clicável com ≥ 44 px de altura | Área de toque medida ≥ 44 px | PX 04 |
| PX-013 | Global · legibilidade | 103 declarações < 14 px em `globals.css`; 58 elementos < 12 px no Cuidado a 390 px | todas | Leitura difícil (público de baixa familiaridade) | P2 | Confirmado | Escala densa herdada de painel | Mínimo 14 px para leitura, 12 px só metadado | Nenhum texto de leitura < 14 px | PX 02/05 |
| PX-014 | Central · composição | Coluna única ~920 px alinhada à esquerda, grande vazio a 1440 px (com um canal e sem dados). Efeito com dados **não visto** | ≥ 1024 | Aproveitamento fraco, hierarquia achatada | P3 | Confirmado (estado inicial) | Container estreito | Revisar após capturar Mensagens/Atividade com dados | Decisão com screenshots dos 4 estados | PX 04 |
| PX-015 | Demo · topo mobile | Dois selects e aviso ocupam ~160 px antes do conteúdo | ≤ 430 | Conteúdo empurrado | P2 | Confirmado | Barra do demo não colapsa | Colapsar em um menu | Conteúdo começa < 100 px | PX 03 |
| PX-016 | Design System · tokens | 163 hex distintos em `globals.css`, 38 em `workspace.css`, roxo do Care fora da paleta, sem aliases semânticos, CSS minificado em linha | n/a | Inconsistência e custo de manutenção | P2 | Confirmado | Crescimento sem camada de tokens | Aliases semânticos e migração por domínio | Cores novas só via token; hex hardcoded em queda mensurável | PX 02 |
| PX-017 | Código · `demo-app.tsx` | 23 linhas, até 2,9 mil caracteres por linha | n/a | Revisão e manutenção difíceis | P3 | Confirmado | Formatação | Formatar e dividir ao tocar o arquivo | Linhas ≤ 120 caracteres | PX 02 |
| PX-018 | Navegação · telas reais | `/area/*` e `/platform/*` não foram executadas com dados e sessão | todas | Lacuna da auditoria | P1 (processo) | n/a | Sem Supabase local | Captura autenticada no CI (artefato) e inspeção | Capturas das rotas críticas em 320/390/1440 no artefato, vistas | PX 02 (AUD-01) |
| PX-019 | Performance | Sem medição em produção | n/a | Metas LCP/INP/CLS sem base | P2 | A verificar | Só `next dev` | Lighthouse/tracing sobre `next start` com dados sintéticos | Relatório com ambiente declarado | PX 05 (PERF-01) |
| PX-020 | Central · testes | Polling, cancelamento, expiração e fechamento sem teste de componente | n/a | Regressão silenciosa | P2 | Confirmado | Projeto sem jsdom | Adicionar ambiente DOM só para esses testes (avaliar custo) ou E2E dedicado | Teste cobre cancelamento do polling | PX 05 |

## Descartados ou não confirmados
- **Menu inferior cobrindo conteúdo:** só aparece em capturas de página inteira; sem prova de cobrimento real.
- **Controles sem nome a 1024 px:** falso positivo da sonda (itens dentro de grupo recolhido; o snapshot de acessibilidade mostra nomes corretos).
- **Contraste:** 0 achados na sonda e no axe; não se descarta problema em estados hover/disabled/foco.

## Pontos fortes a preservar
Hierarquia serifada + ação primária única nas telas operacionais; tabelas que viram listas curtas no mobile; validação com foco, mensagem em texto e anel visível; aviso permanente de modo simulado na Central; QR simulado inequívoco; ausência de erros de console em 147 cargas; `h1`/`main`/`lang` corretos em todas as rotas.

## Itens de auditoria
- **AUD-01** Captura autenticada no CI das rotas `/area/*` (sintético) como artefato recuperável, nas 7 larguras, com inspeção visual. Pré-requisito do PX 02/03.
- **PERF-01** Medição em modo produção, separando laboratório de campo.
- **AUD-02** Teste em aparelho real (iOS e Android): zoom em campos, teclado virtual, área segura, uma mão.
