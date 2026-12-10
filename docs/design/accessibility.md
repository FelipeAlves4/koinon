# Acessibilidade

Meta: WCAG 2.2 AA. É objetivo verificável; nenhum documento ou cálculo isolado declara conformidade.

## Critérios de revisão

- Texto normal com contraste ≥4,5:1; texto grande ≥3:1. Componentes e informação gráfica significativa com contraste não textual adequado.
- Foco de teclado visível, não encoberto e perceptível em todas as superfícies; navegação lógica e sem armadilha.
- HTML semântico, landmarks, ordem de heading coerente, nome/estado/valor acessível, labels e instruções persistentes.
- Mensagens de validação nomeiam o problema e o campo e oferecem como resolver; foco levado ao erro após submissão quando necessário.
- Atualizações de status anunciadas sem leitura excessiva; distinguir erro, progresso e conclusão.
- Informação de status não depende só da cor; tabelas/gráficos mantêm alternativa e rótulos.
- Alvos de pointer ≥24×24 CSS px ou espaçamento que cumpra WCAG; buscar 44×44 px em ações móveis frequentes.
- Zoom de texto a 200%, reflow, orientação móvel e preferência `prefers-reduced-motion`.
- Kanban tem ação equivalente por teclado e controle convencional, como o select já previsto no Care.
- Dialog transfere e restaura foco, recebe nome e fecha com teclado conforme o contrato.

## Pares que precisam de atenção

Emerald `#258C78` com texto branco = 4,12:1, abaixo de 4,5:1; usar tom mais escuro ou texto/superfície alternativa. Gold `#C9A76A` com Ivory = 2,05:1; manter decorativo. Revisar tons claros em badges e microcopy individualmente.

## Verificação

Revisar com teclado e leitor de tela, automação de acessibilidade, contraste e zoom nos fluxos principais; registrar navegador, dispositivo, critérios e defeitos. Ferramentas automáticas complementam revisão manual.

## PX 05

O nome acessível de links e botões deve conter o texto visível (WCAG 2.5.3): prefira não usar `aria-label` quando o texto já descreve. Páginas 404 têm `<main>`. O axe autenticado roda no CI (`tests/px05-a11y-auth.spec.ts`) e bloqueia crítico/sério; ver [product-experience-05.md](product-experience-05.md). Não substitui teste com leitor de tela.
