# Evolução de produto 03 — dashboard operacional e central de trabalho

**Data:** 2026-12-07 · **Branch:** `codex/koinon-product-evolution` · **Base:** `24b17f3db3ef4ca6ddc1ab4fb1dc9078e7af3db2`

## CI e causa do bloqueio

O teste autenticado esperava o nome da organização como `h1` em `/area/conectividade`. O shell da fase 02 atribui o `h1` ao título da rota e mostra a organização no contexto do cabeçalho. A leitura da organização não regrediu. O commit isolado `79dea72` passou no [CI #50](https://github.com/FelipeAlves4/koinon/actions/runs/47849831913): o teste agora verifica separadamente o título, o nome da organização autorizada e a conta autenticada. O administrador da plataforma não possui membership de workspace no cenário sintético; essa exceção é explícita no helper de login, sem reduzir as verificações dos testes de gestor.

## Decisão de produto e dados

`/area` agora prioriza a próxima ação: título contextual, indicadores de pessoas/visitantes/jornadas/tarefas pendentes/tarefas atrasadas, acesso rápido aos módulos existentes, tarefas atribuídas ao usuário, fila pendente, visitantes recentes, jornadas com prazo e registros recentes. O link Connect aparece somente para gestor quando a flag existente está ativa. Os indicadores vêm de contagens reais, sem séries, tendências ou gráficos inferidos. A seção de atividades reúne apenas cadastros de pessoas e tarefas criadas, identificados como tal; não se apresenta como trilha de auditoria completa.

“Minhas prioridades” fica no dashboard, sem nova rota. `care_tasks` já contém `assigned_user_id`, `due_date`, `priority` e `status`. `journeys` já contém responsável, etapa e prazo. A consulta lê a fila da organização e as tarefas do usuário com a sessão Supabase SSR, filtros de `organization_id` e RLS; a condição de membership ativa de `gestor` é conferida no servidor antes de consultar. O escopo selecionado continua sendo resolvido por `getAreaContext` segundo ADR 0013. O usuário sem esse papel vê um estado restrito, sem tarefas ou indicadores. Falhas de leitura produzem “indisponível”, não zero. Não houve migration, `service_role`, novo contrato de autorização ou escrita de dados.

A ordenação de tarefas coloca atrasos primeiro, depois prazo e prioridade. O dia de negócio usa `America/Sao_Paulo`. A amostra é limitada a cinco itens por seção; os links abrem os módulos já disponíveis. A UI não finge filtros ou ações de conclusão inexistentes. O carregamento e o erro de rota usam `area/loading.tsx` e `area/error.tsx`; falhas parciais e listas vazias têm mensagens próprias.

## Visual e tipografia

Os cards usam os tokens aprovados, números tabulares, títulos serifados, texto de apoio contido, badges de prioridade, ícones Lucide e foco global visível. Em telas menores os indicadores passam de cinco para três e duas colunas; os painéis passam a uma coluna. A navegação mobile do shell permanece responsável pelo acesso aos módulos.

A [comparação desktop](../evidence/product-evolution-03/typography-desktop.png) e a [comparação mobile](../evidence/product-evolution-03/typography-mobile.png) usam conteúdo, escala, largura e espaçamento iguais. Georgia/Arial já oferece boa leitura e continuidade da marca. Fraunces/Geist apresenta caráter editorial mais marcado sem ganho claro de legibilidade no conteúdo testado. O par adicionaria **64.520 bytes** em dois WOFF2 latinos, antes de variantes/idiomas, à distribuição do produto. **Decisão:** manter Georgia/Arial globalmente; os arquivos Fraunces/Geist ficam apenas na fixture isolada de teste, com licenças incluídas. A escolha não impede uma avaliação futura com conteúdo mais longo e medição real de carregamento.

## Referências e limites

- [Planning Center Workflows, responsáveis](https://www.planningcenter.com/changelog/people/new-workflow-assignees-tab) e [visão geral](https://help.planningcenter.com/en/139203-workflow-overview.html): a atribuição e o próximo passo devem aparecer junto do trabalho.
- [Attio Tasks](https://attio.com/help/reference/productivity-collaborating/tasks) e [records](https://attio.com/help/reference/managing-your-data/records/create-and-view-records): itens ligados ao registro de origem e contexto acessível em um clique.
- [Linear My Issues](https://linear.app/docs/my-issues): central pessoal e separação entre tarefa própria e fila da equipe.
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/): foco visível, reflow e contraste dos textos são critérios aplicáveis.

Essas referências orientaram hierarquia e fluxo; nenhuma interface proprietária foi reproduzida. Foram seguidos `DESIGN.md`, `UX-CONTRACT.md`, ADR 0013, a documentação da fase 02 e os guias em `docs/design/`. Skills usadas: `koinon-design-system`, `koinon-architecture`, `koinon-security`, `koinon-quality-assurance` e `vercel-react-best-practices`; os guias locais do Next.js instalado foram consultados antes das alterações.

## Evidência e verificação

Capturas sintéticas novas estão em `docs/evidence/product-evolution-03/`: dashboard em 1920×1080, 1366×768, 768×1024 e 390×844, vazio/erro no mobile, foco em 320 px, zoom CSS a 200% e comparação tipográfica desktop/mobile. A fixture `/visual-test/dashboard` só existe em desenvolvimento e se identifica como fictícia; a fixture e as capturas da fase 02 permanecem separadas.

O Playwright local verifica as quatro larguras, ausência de overflow, estado restrito, vazio e erro, foco do link de salto, dois pares de contraste textual ≥ 4,5:1 e reflow em 320 px/zoom CSS 200%. O teste autenticado no CI usa Supabase descartável com duas organizações e dados sintéticos para conferir atribuição, isolamento entre organizações, papel de colaborador, login/logout e capturas operacionais nas quatro larguras. A validação de contraste é complementar e pontual; axe-core não foi adicionado porque não faz parte das dependências atuais e o teste manual/focado já cobre os riscos alterados. Revisão com leitor de tela e auditoria WCAG integral seguem pendentes.

## Resultado dos comandos

| Checagem | Resultado |
| --- | --- |
| Lint, TypeScript, Vitest, build Next.js | Passaram localmente; Vitest: 24 arquivos e 62 testes. |
| Integração Flask, SQL isolado e infraestrutura | Passaram no [CI #51](https://github.com/FelipeAlves4/koinon/actions/runs/47852250332). Python local sem dependências Flask; a integração Flask foi executada no CI. |
| Playwright local de dashboard, shell e tipografia | 5 cenários passaram. |
| Playwright autenticado, acesso cruzado e login/logout | 5 cenários passaram no [CI #51](https://github.com/FelipeAlves4/koinon/actions/runs/47852250332); capturas sintéticas foram anexadas ao job. |

**Limitação local:** este Windows não possui Docker/Supabase CLI para subir a pilha autenticada descartável. O workflow `auth-stack-smoke` executou essa verificação no GitHub Actions. O CI da implementação ficou verde; nenhuma migration foi aplicada remotamente e nenhum deploy ou merge foi feito.
