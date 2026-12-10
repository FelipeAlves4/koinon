# Product Experience 05 · Desempenho, acessibilidade e confiabilidade

Branch `launch/product-experience-05` (base `launch/product-experience-04` @ `31cf3f0`). Só interface, testes e CI: sem backend Flask, RLS, migrations, autenticação, autorização, consentimento, ChannelService, provedores ou flags padrão. Sem PR, merge, deploy, VPS, Evolution ou comunicação real. **CI com os quatro jobs verdes** (quality, isolated-sql, auth-stack-smoke, infrastructure) na run `48595699183` (commit `fa7817d`, código idêntico ao entregue; a última alteração é só documentação).

## Ambiente e método de medição

Laboratório, **não campo**: não é INP e não aprova Core Web Vitals. Runner GitHub Actions (Linux azure, 4 vCPU Xeon 8370C, 16 GB), Chromium 159 do Playwright, `npm run build` + `next start` (produção), PostgreSQL/Supabase descartáveis com dados sintéticos, cache frio (contexto novo por execução), 3 execuções por cenário (mediana no JSON), perfis: desktop 1440×900 sem limitação; mobile 390×844 com CPU 4× e rede 1,6 Mbps/150 ms. Script: `scripts/ux/perf-measure.mjs`. TBT é aproximado (tarefas longas após o FCP). Variação entre runs: a landing, sem mudança de código, oscilou de TBT 102 para 57 ms; só mudanças de CLS e quedas grandes são atribuíveis a código.

**Produção autenticada exigiu um proxy TLS descartável** (`scripts/ux/tls-proxy.mjs`): o app recusa Supabase em `http` fora do desenvolvimento (regra de segurança mantida). O proxy escuta só em loopback, com certificado autoassinado de 1 dia.

Aviso: `/visual-test/*` responde 404 em build de produção; a primeira medição local dessas rotas (arquivo `perf-local-fixtures-invalid-404.json`) **não vale** e não foi usada.

## Baseline e depois (produção, mobile limitado, mediana)

Antes = run `48568942104` (já com gráficos da demo lazy e texto 14 px); depois = run `48581038710`. Evidências: `docs/evidence/product-experience-05/perf-prod-*.json`.

| Rota | CLS antes → depois | LCP (ms) antes → depois | TBT (ms) |
|---|---|---|---|
| Central de Comunicação | 0,156 → 0,054 | 2212 → 2104 | 136 → 71 |
| Conectividade (Connect) | 0,255 → 0,012 | 1188 → 896 | 109 → 72 |
| Visão geral, Pessoas, Perfil, Cuidado, Jornadas, Comunicação | 0 → 0 | 0,6 s a 1,2 s | 60 a 76 |
| Demo `/demo/gestor` | 0 | 868 | 308 (runner; ver abaixo) |

Desktop: LCP 68 a 530 ms, CLS ≤ 0,03, TBT 0. JS por rota 136 a 368 KB, CSS 21 a 27 KB, 14 a 53 requisições, 0 a 1 requisição duplicada (`conectividade`). Todas as metas de laboratório (LCP ≤ 2,5 s, CLS ≤ 0,1) foram atendidas depois das correções; INP não foi medido.

## Otimizações (justificadas por medição)

1. **CLS da Central** (0,156): o aviso "Modo de demonstração" aparecia acima das abas depois do carregamento e empurrava tudo. Agora fica dentro do painel.
2. **CLS do Connect** (0,255): a área da conversa e o histórico mudavam de altura ao carregar. Altura reservada (`min(56vh, 460px)`), região rolável focável com nome (`role=log`) e coluna lateral com altura mínima.
3. **Gráficos da demo** em import dinâmico (recharts fora do JS inicial): em teste local, mobile limitado, TBT 634 → 283 ms e LCP 3200 → 2536 ms (5 execuções, mesma máquina). A demo continua com LCP perto da meta e fica para a PX 06; o ganho no CI foi dentro da variação do runner.
4. `onChanged` da Central estável (`useCallback`), para o polling do pareamento não reiniciar a cada render.

Não houve cache novo nem alteração de `no-store`.

## Acessibilidade autenticada (axe-core, WCAG 2.0/2.1/2.2 A e AA + best practices)

`tests/px05-a11y-auth.spec.ts`: 67 varreduras (gestor a 320, 390 e 1440 px; colaborador; administrador da plataforma; segunda organização), em telas preenchidas, cadastro rápido aberto e com "Mais dados", cadastro completo aberto, perfil por seção (8 seções no celular), Menu Mais, Central (abas e pareamento) e Cuidado (legado e personalizadas). Nenhuma regra desligada, elemento escondido ou rota excluída.

| Rodada | Crítico | Sério | Moderado | Menor |
|---|---|---|---|---|
| `48568942104` | 0 | 49 | 4 | 2 |
| `48581038710` | 0 | 18 | 0 | 0 |
| `48588480958` (final, 69 varreduras) | **0** | **0** | **0** | **0** |

Corrigido: rótulo do menu inferior sem o texto visível "Início"; seletor de organização, cartões de indicadores e menu da conta com `aria-label` diferente do texto visível (2.5.3); página 404 sem `<main>` (`src/app/not-found.tsx`); cabeçalho de tabela vazio em Igrejas; links soltos abaixo de 24 px no desktop. O portão `KOINON_AXE_GATE=true` está ligado no CI, bloqueia crítico/sério e passou. A lista de jornadas personalizadas no celular com dados persistidos também ficou sem violações (`axe-journeys-persisted.json`). A ausência de violações automáticas **não prova conformidade WCAG**.

## Teclado, foco, movimento e reflow

`tests/px05-accessibility.spec.ts` (fixtures) e `tests/px05-keyboard-auth.spec.ts` (banco descartável): Tab/Shift+Tab/Enter/Espaço/Escape/Home/End; abas da Central por setas; etapa das jornadas por botão com foco visível; pareamento e Menu Mais prendem o foco e devolvem ao botão; Nova pessoa idem; no Perfil mobile (`:target`/`:has()`) nenhuma seção oculta recebe foco em 40 Tabs, Voltar retorna à seção anterior, a barra é navegação por âncoras (sem `role=tab`) e texto digitado em uma seção sobrevive à troca. `prefers-reduced-motion: reduce` validado em execução (nenhuma animação infinita ou longa em 6 telas; diálogo sem transição). Reflow: sem rolagem lateral a 640×512 (≈ 200%) e 320×256 (≈ 400%), e com o espaçamento de texto da WCAG 1.4.12. **Limite:** o Playwright não reproduz o zoom do navegador; são viewports equivalentes, não teste real de zoom.

## Legibilidade (PX-013)

Texto abaixo de 14 px nas rotas autenticadas a 390 px: **164 → 29**; a 1440 px: 334 → 54. Rotas de fixture/demo: 146 → 44. O piso de 14 px vale para texto operacional, rótulos e instruções (`--k-fs-help` passou de 13 para 14 px); o que sobra a 390 px (29) é metadado: 15 selos/badges, 12 textos classificados como operacionais pela heurística (data/linha auxiliar), 1 link, 1 instrução. Classificação por categoria vem de `smallCategories` na sonda; o resto é decisão registrada: selos e *eyebrows* ficam em 12 px (nunca abaixo). Não se reduziu fonte para evitar overflow.

## Pareamento: expiração, recuperação e polling

`tests/px05-pairing-reliability.spec.ts` (10 testes, relógio do Playwright e falhas injetadas pela API em memória da fixture, sem rede e sem WhatsApp): pedido inicial único; consulta a cada 3 s, uma por vez (nunca concorrente, mesmo com resposta lenta); QR expira e some; "Novo pareamento" recupera; serviço indisponível no pedido do código e falhas temporárias na consulta; fechar cancela o polling em voo (aborto), devolve o foco e nenhuma consulta nova ocorre; resposta atrasada depois do fechamento é ignorada; estado terminal (conectado) para o polling; reabrir reinicia um único polling; limite de 5 minutos. Desmontagem ocorre ao fechar (o diálogo é desmontado). Observação: em desenvolvimento o StrictMode monta duas vezes; a fixture só conta o pedido que seguiu.

## Módulo desligado

`tests/px05-central-disabled.spec.ts`, servidor de teste separado com as flags padrão: estado "Central de Comunicação indisponível", sem tablist nem botões operacionais, nenhuma requisição a `/api/v1/communication/`, resposta 404 do BFF para listar e simular, nenhuma pista de segredo na página, link de entrada ausente. Passou no CI.

## Jornadas personalizadas persistidas

`tests/px05-journeys-persisted.spec.ts`, contra o PostgreSQL descartável, ações reais: publicar uma jornada sintética (editor), inserir pessoa, lista por etapa no celular com botões de etapa, concluir etapa, recarregar e confirmar persistência; desktop mantém o quadro por colunas; outra organização não vê jornada nem pessoa. Inserir a mesma pessoa de novo é recusado pelo banco ("person already has an open journey"); o teste registra se a tela mostra alerta e exige que não haja duplicata. **Resultado: 3 de 3 testes passaram no CI (run `48595699183`).** Proteção contra duplicidade: o banco recusa a segunda jornada aberta; o teste prova que não há duplicata na tela (um único cartão da pessoa) e registra se um alerta foi exibido; o texto exato do alerta não foi verificado.

## Dívida de CSS

`scripts/ux/hardcoded-colors.mjs`: `people.css` 13 → 12 e `dashboard.css` 15 → 14 literais (valores idênticos migrados para `--k-success-bg`); `design-system.css` mantém 4 literais em regras. Os novos estilos usam tokens. Migração incremental; sem refatoração global.

## Aparelhos físicos (AUD-02), leitores de tela

**Nenhum aparelho físico nem leitor de tela (NVDA, TalkBack, VoiceOver) foi usado.** O roteiro `docs/design/mobile-device-test-script.md` ganhou instruções seguras para acessar o ambiente local pelo celular (rede privada, só a porta do app, sem desligar autenticação, só dados sintéticos) e os itens 18 a 23. Árvores de acessibilidade e o axe são evidência complementar, não substituem teste manual.

## Regressões e correções feitas no caminho

- Meu CSS `text-link` de 24 px anulou o alvo de 44 px de "Usar modelo" em Comunicação (99×24; 96,6% de alvos): restrito a ponteiro fino e largura > 800 px.
- `th` com texto só para leitor de tela criou overflow em `platform-igrejas` a 390 px: `position: relative`.
- O servidor de produção da medição ficou na porta 3000 e foi reaproveitado pelo Playwright (login falhava com `error=credentials`): encerrado explicitamente.
- Instalação do Chromium no runner falhou duas vezes por espelho de pacotes: nova tentativa automática (3×).
- Testes de fixture clicavam antes da hidratação sob carga: repetem o clique até surtir efeito.

## Limitações e pendências

- Medições de laboratório com variação de runner; sem dados de campo; sem INP.
- Zoom real do navegador, teclado virtual, leitores de tela e aparelhos físicos: pendentes.
- Heurística de classificação de texto pequeno é aproximada.
- A demo pública continua pesada (≈ 370 KB de JS e TBT acima de 300 ms no mobile limitado): fica para a PX 06.
- Dívida de cores literais em `globals.css` (103 declarações de fonte pequenas e muitos hex) não tratada.
- Dependência futura (backend): preferência persistida para ocultar dados sensíveis (PX-025).

## Critérios: provados e não provados

**Provados (CI `48595699183` e rodadas anteriores, dados sintéticos):** desempenho medido em build de produção autenticado com comparação antes/depois; CLS ≤ 0,054 e LCP ≤ 2,2 s em todas as rotas medidas (laboratório); axe autenticado sem violações em 69 varreduras (portão ligado); alvos de toque 100% (146/146 a 390 px, 145/145 a 320 px) e sem overflow nas rotas autenticadas; campos ≥ 16 px; texto < 14 px 164 → 29; teclado, foco e devolução de foco em diálogos e Menu Mais; Perfil `:target` sem foco em seção oculta e com Voltar; reduced motion em execução; reflow equivalente a 200%/400%; pareamento (expiração, recuperação, cancelamento, concorrência, resposta atrasada); módulo desligado; jornadas personalizadas persistidas, com isolamento entre organizações; quatro jobs verdes.

**Não provados:** Core Web Vitals de campo e INP; testes em aparelho físico (Android, iPhone); leitores de tela (NVDA, TalkBack, VoiceOver); zoom real do navegador e teclado virtual; conformidade WCAG 2.2 AA integral (a automação cobre só parte); texto exato do alerta de segunda inserção; demonstração pública pesada; dívida de cores literais em `globals.css`; as medições do portão não têm limite numérico de desempenho (são informativas).

## Recomendação

**GO condicional para a validação humana do produto e para a PX 06** (acabamento comercial, onboarding e demonstração). A condição é executar o AUD-02 em aparelho físico e uma passada com leitor de tela. A PX 06 não foi iniciada.
