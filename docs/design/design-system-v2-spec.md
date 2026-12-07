# Especificação candidata — Design System 2.0

**Estado:** proposta para prototipagem e validação. Os valores abaixo são candidatos semânticos, não tokens aprovados para uso global. Os tokens existentes e `UX-CONTRACT.md` prevalecem até aprovação explícita em projeto.

## Direção cromática

Preservar o verde e o dourado, separar a cor de marca dos estados semânticos e definir cores por função. Valores hex finais devem vir de contraste calculado, amostras em telas claras/escuras e aprovação da marca.

| Token semântico candidato | Uso |
|---|---|
| `brand.forest` | navegação e superfície de marca |
| `brand.emerald` | ação primária e links ativos |
| `brand.gold` | acento editorial e foco de marca, não status isolado |
| `surface.canvas`, `surface.panel`, `surface.raised` | fundo, painel, camada |
| `text.primary`, `text.secondary`, `text.muted`, `text.inverse` | hierarquia de texto |
| `border.default`, `border.strong`, `focus.ring` | separação e foco |
| `state.success`, `state.warning`, `state.danger`, `state.info` | status acompanhado de rótulo/ícone, não apenas cor |
| `data.series.1..n` | séries de gráficos com paleta redundante/compatível |

**Critério:** texto normal ≥4.5:1; texto grande ≥3:1; controles, gráficos e indicador de foco precisam de contraste não textual apropriado; validar todas as combinações efetivamente usadas e estados hover/disabled. O alvo de acessibilidade inclui WCAG 2.2 AA, inclusive foco não oculto, foco visível e Target Size (Minimum) com suas exceções.

## Tipografia e escala candidata

Manter por enquanto Georgia/Times em título editorial e Arial/Helvetica em UI, como refletido na documentação atual. Avaliar família de UI futura apenas com fontes self-hosted e comparação testada. Fallback, latin-ext/acentos, peso variável, pacote transferido e CLS são requisitos.

| Papel | Candidato | Aplicação |
|---|---:|---|
| Display | 40–56 px / 1.1 | somente landing/capa |
| H1 | 32–40 px / 1.2 | título de página |
| H2 | 24–32 px / 1.3 | título de painel |
| H3 | 18–22 px / 1.35 | seção |
| Corpo | 14–16 px / 1.5 | operacional, preferir 15–16 |
| Label | 13–14 px / 1.4 | rótulo de campo/coluna |
| Caption | ≥12 px / 1.35 | metadado não essencial |
| Dado/ID | 12–14 px, tabular | números e identificadores |

## Espaço e forma candidatos

- Escala base 4 px (`space.1..12`); gutter 16 px mobile, 24 px tablet, 32 px desktop; manter limites de conteúdo já documentados no layout atual.
- Cantos: controles 8–10 px; painéis 12–16 px; chips arredondados somente onde comunicam status/seleção. Evitar border-radius uniforme sem hierarquia.
- Linhas de tabela 44–52 px; targets interativos preferencialmente 40–44 px, ainda que o requisito AA de 24 CSS px tenha exceções. Alvos menores adjacentes exigem espaçamento.
- Elevação discreta e tokens explícitos; sem sombra colorida recorrente. Separadores devem funcionar em tema de alto contraste.

## Componentes e estados mínimos

| Componente | Estados/contratos obrigatórios |
|---|---|
| Button | default, hover para ponteiro, focus-visible, pressed, disabled, busy; verbo específico; busy desativa duplicidade e anuncia estado |
| IconButton | nome acessível obrigatório, alvo confortável, tooltip complementar |
| Input/Textarea | label visível, ajuda/erro via `aria-describedby`, `aria-invalid`, erro persiste, autocomplete/type adequados |
| Select/Combobox | nativo por padrão; combobox somente com pesquisa verdadeira; operação por teclado, estado vazio/loading |
| Dialog/Drawer | título/descrição, foco contido/restaurado, Escape, scroll/teclado mobile, confirmação de ação perigosa |
| Table | `caption`/nome, headers, sort state, seleção acessível, loading/empty/error, paginação anunciada |
| Search/Filter | label, filtros aplicados visíveis, reset, query preservada no back quando esperado |
| Tabs | keyboard pattern WAI-ARIA; links se navegam entre páginas |
| Toast/Status | não esconder erros; live region e texto independente de cor |
| Chart | título, unidade, período, legenda e alternativa textual/tabela; teclado para interação |
| Kanban | alternativa não arrastável; destino e mudança de estado anunciados |
| Skeleton/Empty | dimensão estável; texto de vazio indica próximo passo; falha permite recuperação |

## Ícones, movimento e modo escuro

- Continuar Lucide; tamanho base 16/18/20 px alinhado à densidade. Evitar ícone decorativo desnecessário e proibir ícone isolado sem nome acessível.
- Usar os tokens atuais de `docs/design/motion-system.md` até revisão; preferência por transições CSS específicas e motion curto. Respeitar redução de movimento; nunca depender de movimento para compreensão.
- Tema escuro está fora da aprovação. Se validado, os tokens devem ser reatribuídos semanticamente e medidos em dialogs, selects, gráficos, screenshot e navegador real; preservar escolha do usuário e sistema operacional.

## Responsividade, conteúdo e acessibilidade

Validar 320, 390, 768, 1024 e 1280 px; zoom 200%; orientação; teclado virtual; leitura horizontal contida; safe area e sticky nav. PT-BR é locale padrão. Data, timezone, moeda e plural precisam de formatter explícito. WCAG 2.2 AA será critério e combinação de axe/automação + revisão manual, não promessa decorrente da spec.

## Critério para aprovação de tokens

1. Paleta possui swatches e cálculo de todas as combinações de texto/controles, inclusive estados.
2. Protótipos de landing, dashboard, tabela de Pessoas, formulário e diálogo revistos por equipe e usuários-alvo.
3. Contraste, zoom, leitor de tela, teclado e tema escuro (se incluído) passam revisão; bundle/CLS medidos se mudar fonte.
4. Nome e valor final são registrados, CSS vars atualizadas por compatibilidade gradual e componentes cobertos por testes.
