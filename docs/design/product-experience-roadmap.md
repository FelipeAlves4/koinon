# Product Experience · Roteiro

Baseado em [product-experience-01-audit.md](product-experience-01-audit.md) e [product-experience-backlog.md](product-experience-backlog.md). Cada fase é incremental, sem redesign global, e começa e termina com capturas antes/depois inspecionadas.

## Pré-requisito comum
**AUD-01 — feito para `/area/*`** (artefato `px-audit-authenticated`, run `48457760706`). Resta `/platform/*` e capturar o estado "entregue" da Central. O teste de captura pode ser reutilizado como linha de base antes/depois de cada fase.

## PX 02 · Design System e componentes compartilhados
- Aliases semânticos de cor, escala tipográfica (leitura ≥ 14 px, campos 16 px no toque), escala de alvos (44 px).
- `Button`, `Field/Select`, `Dialog` com as novas alturas; devolução de foco; checkboxes com área de rótulo.
- Formatar CSS/TSX minificado ao tocar (PX-016, PX-017).
- **Itens:** PX-003, PX-004, PX-011, PX-013, PX-016, PX-017, PX-018.
- **Pronto quando:** ≥ 95% dos alvos ≥ 44 px a 390 px nas rotas críticas; nenhum hex novo fora de token; typecheck, lint, Vitest e E2E existentes verdes.

## PX 03 · Workspace, navegação e Mobile First
- Abas rolantes ou curtas que cabem; menu "Mais"/gaveta; topo do demo recolhido; diálogos como folha inferior; sem overflow.
- **Itens:** PX-001, PX-002, PX-007, PX-009, PX-015.
- **Pronto quando:** `hOverflow=false` de 320 a 1440 em todas as rotas; as 4 abas da Central alcançáveis a 320 px; ação principal do pareamento visível sem rolar a 360×640.

## PX 04 · Refinamento dos módulos operacionais
- Cadastro rápido de visitante (≤ 3 interações, 2 campos), `inputmode`/`autocomplete`, destinatários com alvo grande, composição da Central com dados.
- Capturar Mensagens e Atividade com dados antes de decidir o layout.
- **Itens:** PX-008, PX-012, PX-014.
- **Pronto quando:** jornada do visitante medida em dispositivo móvel; decisão da Central registrada com 4 estados capturados.

## PX 05 · Performance e acessibilidade
- Região rolável focável, hierarquia de títulos, foco em diálogos, mínimos de fonte, reflow a 200%, teste com leitor de tela.
- Medição em `next start`: LCP, CLS, INP (com interação), bundle, requisições; skeletons onde faltam.
- Teste de componente para polling/cancelamento/expiração (decidir custo do ambiente DOM).
- **Itens:** PX-005, PX-006, PX-010, PX-013, PX-019, PX-020, AUD-02.
- **Pronto quando:** axe sem `serious/critical`; relatório de desempenho com ambiente declarado; teste do cancelamento do polling.

## PX 06 · Acabamento comercial
- Microinterações essenciais, estados vazios acolhedores, copy, consistência final, marketing.
- Só depois de PX 02–05. Qualquer movimento respeita `prefers-reduced-motion`.

## Ordem e dependências
AUD-01 → PX 02 → PX 03 → PX 04 → PX 05 → PX 06. PX 02 e PX 03 podem ser fatiados por módulo (Pessoas e Comunicação primeiro, pelo uso em culto). Nenhuma fase altera dados, RLS, backend ou flags.

## Andamento (2026-12-10)

- **AUD-01:** feito, incluindo `/platform/*` e o estado "entregue" da Central.
- **PX 02:** implementada e medida; ver [product-experience-02.md](product-experience-02.md). Recomendação: GO para PX 03. Faltam, e passam para as fases seguintes: texto operacional ≥ 14 px (PX 05), migração do `globals.css` (PX 05/06), reorganização de Cuidado, Perfil e Visão geral no celular (PX 03), e teste em aparelho real (AUD-02).

## Andamento (PX 03, 2026-12-10)

PX 03 implementada: ver [product-experience-03.md](product-experience-03.md). GO para PX 04. Pendentes: aparelho real (AUD-02), jornadas personalizadas no celular, tamanho do Perfil, axe nas rotas, texto operacional ≥ 14 px (PX 05).

## Andamento (PX 04, 2026-12-10)

PX 04 implementada: ver [product-experience-04.md](product-experience-04.md). CI `48554277569` verde. GO condicional para PX 05; pendentes: aparelho real, jornadas com dados persistidos, QR expirando, texto < 14 px restante. PX 05 não iniciada.

## Andamento (PX 05, 2026-12-10)

PX 05 implementada: ver [product-experience-05.md](product-experience-05.md). GO condicional para PX 06 (acabamento comercial, onboarding e demonstração); pendentes: aparelho físico, leitor de tela, zoom real, dados de campo, peso da demo. PX 06 não iniciada.
