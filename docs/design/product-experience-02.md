# Product Experience 02 · Design System e componentes compartilhados

Branch `launch/product-experience-02`, de `launch/product-experience-01` @ `c8586b2`. Só camada visual: sem mudança em backend, RLS, migrations, autenticação, autorização, flags, consentimento, `ChannelService` ou provedores. Evolution segue desligada. Sem PR, merge ou deploy; os workflows só rodam testes.

## O que foi implementado

| Bloco | Entrega | Arquivos |
|---|---|---|
| A · Tokens | Camada semântica `--k-*` estendida (fundos, texto principal/secundário/auxiliar, bordas, ação primária/secundária/hover/active, foco, desabilitado, sucesso/atenção/erro/informação com fundo, espaço de 4 px, alturas de controle, escala tipográfica) | `src/app/design-system.css` (novo, carregado depois de `workspace.css`) |
| B · Componentes | `Button` (loading com largura estável, aviso para ícone sem nome), `Field` (rótulo, ajuda, erro, `aria-describedby/invalid`), `StateMessage` (sete estados, sempre com texto), `Dialog` (devolve o foco a quem abriu, mesmo sem `Trigger`; altura limitada), linhas de checkbox/radio com área do rótulo | `src/components/ui/{button,field,feedback,dialog}.tsx` |
| C · Abas | `Tabs` (abas que trocam conteúdo) e `SectionNav` (âncoras, sem `role=tab`), com rolagem até a ativa, aviso de borda e teclado | `src/components/ui/tabs.tsx`; adotado na Central, no Cuidado e no Perfil |
| D · Provas | Sonda de medição reutilizável, teste Playwright dedicado, testes Vitest dos componentes, captura autenticada antes/depois | `tests/support/ux-probe.ts`, `tests/design-system.spec.ts`, `src/components/ui/ui.test.tsx`, `tests/product-experience-audit.spec.ts` |

Também: `scripts/ux/hardcoded-colors.mjs` (contagem reproduzível de hex), correções de largura (`/demo/admin`, painel do demo), botão "Enviar" do Connect sem tamanho, alturas de 42/38/34 px que sobrepunham o padrão, e remoção das regras antigas de abas (`.cc-tabs`, `.care-tabs`, `.people-v2-sections`).

### Decisões
- **Densidade:** desktop com mouse mantém controles de 40 px e campos de 14 px; em tela de toque (`max-width: 760px` ou `pointer: coarse`) botões e campos têm 44 px e campos 16 px. Nada alarga layout desktop.
- **Foco:** o anel global usava o dourado da marca (~2:1 em superfícies claras). Passou a usar `--k-focus` (`#916a27`); no fundo escuro, mint.
- **Borda de campo:** `#cdd5ce` (1,5:1) → `#7b8d85` (≥ 3:1, WCAG 1.4.11). É a mudança visual mais perceptível nos formulários.
- **Piso tipográfico:** nada abaixo de 12 px; auxiliar 13 px; operacional 14 px; metadado (selos, rótulos em caixa-alta) 12 px. As regras usam `:root:root` de propósito, porque o CSS de página é carregado depois e venceria.
- **Abas:** `Tabs` só onde há troca de conteúdo (Central, Cuidado). O Perfil usa `SectionNav` (âncoras), não abas. Não se reorganizou o Perfil nem o Cuidado (PX 03).
- **Breadcrumb no toque:** a área de toque cresce com `padding` e `margin` negativos para o cabeçalho não crescer; a sobreposição é de 14 px acima e abaixo do link.

## Métricas (mesmo teste, mesmos dados sintéticos, mesmo ambiente de CI)

Antes = run `48461642539` (código de `c8586b2` + sonda nova). Depois = run `48468378836` (`eab87cc`). Rotas `/area/*`, 11 rotas, excluídas as de `/platform`. A sonda exclui elementos ocultos, fora da tela, `aria-hidden`; mede checkbox/radio pela caixa do rótulo; separa links inline em texto corrido. Arquivos: `docs/evidence/product-experience-02/metrics-{before,after}.json`.

| Métrica | 320 px | 390 px | 1440 px |
|---|---|---|---|
| Alvos ≥ 44 px, antes | 32,9% (48/146) | 33,3% (49/147) | 19,3% (45/233) |
| Alvos ≥ 44 px, depois | **100% (146/146)** | **100% (147/147)** | 31,8% (74/233) |
| Campos com fonte < 16 px, antes → depois | 13/13 → **0/13** | 13/13 → **0/13** | 14/14 → 14/14 (desktop mantém 14 px de propósito) |
| Textos < 12 px, antes → depois | 94 → 10 | 94 → 10 | 123 → 19 |
| Textos < 14 px, antes → depois | 231/377 → 195/377 | 231/380 → 195/379 | 403/567 → 363/567 |
| Páginas com rolagem lateral (`/area`) | 0 → 0 | 0 → 0 | 0 → 0 |

Por rota a 390 px (alvos ≥ 44): Visão geral 26,7% → 100%, Pessoas 15% → 100%, Perfil 11,5% → 100%, Cuidado 47,1% → 100%, Comunicação 25% → 100%, Central 63,6% → 100%, Jornadas 70% → 100%, Relatórios 60% → 100%.

**Leitura honesta:**
- A meta de 95% a 390 px foi **atingida com a amostra completa das 11 rotas**, sem trocar a amostra. As exceções de antes (links de texto corrido) continuam excluídas pela regra "inline em texto" e foram contadas à parte.
- A meta de 44 px é padrão do produto, não exigência da WCAG; a amostra mede só elementos que a sonda reconhece (`a`, `button`, `input`, `select`, `textarea`, `[role=tab]`). Pseudocontroles em `span` não entram (ex.: "Anterior" desabilitado da paginação, que foi igualado em altura).
- **Textos < 14 px quase não mudaram (195/379):** a maior parte é texto auxiliar de 12–13 px (rótulos de lista, datas, indicadores) que mantive de propósito. Só o piso de 12 px foi cumprido de fato (10 restantes, concentrados em cabeçalhos de tabela e rótulos de métrica). **A diretriz "operacional ≥ 14 px" não foi atingida**; fica para PX 05 com decisão por componente.
- Desktop 1440 px: 31,8% dos alvos ≥ 44 px é esperado (controles de 40 px por decisão de densidade); não é meta.
- `/platform/*` (observação, fora da meta): 76,9% a 92,3% a 390 px; `platform-acessos` ainda tem rolagem lateral a 390 px (já existia, não é de `/area`).
- axe-core nos fixtures e no demo: **2 achados antes e 2 depois**, os mesmos (`heading-order` no Kanban do demo, `scrollable-region-focusable` na tabela da Comunicação do demo). Não foram corrigidos (PX-005/006, PX 05). axe não prova conformidade WCAG.
- Cores hardcoded (`node scripts/ux/hardcoded-colors.mjs <rev|WORKTREE> <arquivos>`, hex fora de definição de token): `central.css` 8 → **0**; `workspace.css` 32 → **19**; `design-system.css` 0 em regras e 14 definições de token (novo); `globals.css` 213 em regras (**não migrado**, igual a antes).

## Testes

| Verificação | Resultado |
|---|---|
| `tsc --noEmit`, `eslint src tests` | limpos |
| Vitest completo (local) | 190 passaram, 2 skips, **1 arquivo falhou só por ambiente**: `connect-ai.integration.test.ts` precisa do Python de teste local; o mesmo teste passa no CI |
| Vitest novo `ui.test.tsx` (15) | passaram: teclado das abas, semântica de `Tabs`/`SectionNav`, `Button loading`, `Field`, `StateMessage` |
| Playwright novo `design-system.spec.ts` (13, local e CI) | passaram: abas a 320 e 390 px alcançáveis e sem rolagem lateral, aviso de borda, setas/Home/End e tabindex móvel, devolução de foco do pareamento, diálogo dentro da tela com botões ≥ 44 px, campos 16 px e ≥ 44 px no celular, 40 px no desktop, validação com foco e `aria-invalid`, sem rolagem lateral em 11 rotas a 320/390/430, linhas de checkbox/radio ≥ 44 px |
| `npm run build` (local) | concluiu sem erro |
| CI `48468378836` | **quatro jobs verdes** (`quality`, `isolated-sql`, `auth-stack-smoke`, `infrastructure`); inclui os Playwright existentes (autenticação, cadastro, Central de Comunicação de 18 passos, Firebase) |

O primeiro run de PX 02 com todas as mudanças (`48464245070`) também ficou verde; ele mostrou 81% de alvos ≥ 44 px e levou às correções seguintes.

## Capturas e inspeção

Artefato do CI: `px-audit-authenticated` nos runs `48461642539` (antes) e `48468378836` (depois), 14 dias. No repositório só o essencial em `docs/evidence/product-experience-02/{before,after}/` (7 pares) e os JSONs de métricas. **Inspecionadas por mim:** Central Atividade 320 (antes e depois), Central Mensagens 390, Perfil 390, Cuidado 390, Pessoas 390, Visão geral 390 (depois), e a Central em 390 (antes). As demais, só por métrica.

Vi de fato:
- **Resolvido:** abas da Central a 320 px agora mostram a aba ativa e um esmaecimento na borda indicando continuação; no Perfil, o esmaecimento no fim mostra que há mais; no Cuidado, idem. Botões e campos maiores e legíveis em Pessoas e na Central.
- **Estado entregue** da Central (antes 422): agora capturado (selo "Entregue" na Central/Mensagens).
- **`/platform/*`:** capturado (5 rotas, 390 e 1440).

## Regressões e limitações

- **Densidade no celular:** a Visão geral ficou mais "arejada" (links de painel e itens de lista com 44 px). É o efeito pretendido para o toque, mas aumenta a rolagem; revisar em PX 03.
- **Cuidado, quadro Kanban:** colunas continuam com rolagem lateral e os cartões cortam texto ("Contato pe…"); com campos de 16 px o corte ficou ligeiramente maior. Não reorganizado nesta fase (PX 03/PX-022).
- **Abas centralizadas:** ao selecionar uma aba no fim da lista, as primeiras ficam atrás do esmaecimento da esquerda (a 390 px, em "Mensagens", "Visão geral" fica fora da tela). Intencional, mas pode confundir; acompanhar.
- **Contraste do campo desabilitado** (`--k-disabled-text` em `--k-disabled-bg`) não foi medido formalmente; elementos desabilitados são isentos na WCAG.
- **Não testado:** zoom automático do iOS (campos de 16 px é a medida, mas **não há teste em aparelho**), teclado virtual, leitor de tela, zoom de 200%, `prefers-reduced-motion` em execução.
- **Pendente de PX 05:** hierarquia de títulos do Kanban, região rolável focável, texto operacional ≥ 14 px, migração do restante do `globals.css`, dívida de CSS minificado (PX-017 só tratado nos arquivos tocados).
- Achado fora do escopo, só documentado: `platform-acessos` com rolagem lateral a 390 px.

## Recomendação

**GO para PX 03 (Workspace, navegação e Mobile First)**, com estas entradas: Cuidado e Perfil no celular (PX-022/023), menu inferior (PX-024), densidade da Visão geral, rolagem lateral de `platform-acessos`, e a validação em aparelho real (AUD-02) antes de afirmar o fim do zoom no iOS. Não iniciada.
