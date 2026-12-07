# Revisão de design e qualidade

## Escopo da revisão

- Tarefa, fonte de dados e permissão permanecem corretas.
- Layout sem overflow horizontal não intencional em 320, 390, 768, 1024 e desktop; testar conteúdo extremo.
- Loading, vazio, erro, desabilitado, sucesso confirmado e estado pendente têm tratamento explícito.
- Hierarquia, legibilidade, conteúdo em pt-BR e controles consistentes com `UX-CONTRACT.md`.
- Teclado, foco, leitor de tela/nomes, zoom, contraste AA, tamanho de alvo e reduced motion.
- Mobile, safe areas, tabela/kanban alternativos e teclado virtual.
- CLS medido quando há mudança de fonte/imagem; bundle medido quando muda dependência; não afirmar performance sem dados.
- Reuso e custo de manutenção; compatibilidade com Next.js instalado e orientação local.

## Evidência

Usar testes Vitest e Playwright existentes quando apropriado; screenshots antes/depois precisam corresponder ao estado revisado e não substituir mudanças locais sem examiná-las. Para defeitos, registrar passo, viewport, navegador, esperado e observado. Screenshots atuais: `docs/screenshots/dashboard-desktop.png` (1280×720) e `docs/screenshots/landing-mobile.png` (390×844); ambos já estavam modificados antes desta alteração, portanto foram preservados e não tratados como baseline limpa.

## Auditoria desta edição

Leitura estática de `DESIGN.md`, `UX-CONTRACT.md`, `AGENTS.md`, `package.json`, CSS global, shells, componentes UI, landing, login, dashboard, Connect, People, Care, Flow e Platform; inspeção do teste Playwright e inventário Vitest; consulta da documentação instalada Next.js 16.4.6 sobre CSS e `next/font`. Não foram rodados testes, benchmarks ou auditoria automatizada de acessibilidade nesta edição. Não foram alteradas interfaces, regras funcionais, autenticação, banco ou integrações.

## Referências externas

- WCAG 2.2: [contraste mínimo e uso de cor](https://www.w3.org/TR/WCAG22/#contrast-minimum), [tamanho do alvo](https://www.w3.org/TR/WCAG22/#target-size-minimum) e [foco não oculto](https://www.w3.org/TR/WCAG22/#focus-not-obscured-minimum).
- Linear: [princípios de hierarquia e atenção](https://linear.app/now/behind-the-latest-design-refresh).
- Attio: [navegação entre sidebar e painel de dados](https://attio.com/help/reference/attio-101/introduction-to-navigating-attio).
- Vercel: [navegação do dashboard e mobile](https://vercel.com/changelog/dashboard-navigation-redesign-rollout).
- Carbon: [princípios inclusivos, modulares e consistentes](https://www.carbondesignsystem.com/getting-started/about-carbon).
- Atlassian: [fundamentos, tokens e componentes](https://atlassian.design/get-started/about-atlassian-design-system/).
- Next.js instalado: `node_modules/next/dist/docs/01-app/01-getting-started/11-css.md` e `13-fonts.md`.

Essas fontes orientam critérios e conceitos; nenhuma interface proprietária foi copiada.
