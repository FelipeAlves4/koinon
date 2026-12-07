# Evolução de produto 02 — implementação e evidências

**Data:** 2026-12-07 · **Identidade de trabalho:** Koinon Premium — Human & Intelligent.

## Decisões visuais

Mantivemos o símbolo de dois traços, o verde Deep/Emerald, o dourado como detalhe e Georgia/Arial. A proposta de Fraunces/Geist, dark mode e troca global de fontes segue sem aprovação ou medição. O conteúdo operacional usa superfícies claras, bordas discretas, numerais tabulares, hierarquia mais contida e navegação escura que deixa a tarefa em destaque. O dashboard continua a receber exclusivamente os dados autorizados de `getAreaContext`. A página `/visual-test/area` existe somente em desenvolvimento e apresenta dados fictícios explicitamente identificados; em produção retorna 404.

Referências consultadas: [Linear, hierarquia e menor competição visual](https://linear.app/now/behind-the-latest-design-refresh); [Attio, sidebar, painel principal e troca de workspace](https://attio.com/help/reference/attio-101/introduction-to-navigating-attio); [Planning Center People, listas e jornadas de acompanhamento](https://www.planningcenter.com/people); [WCAG 2.2](https://www.w3.org/TR/WCAG22/). Os documentos da fase anterior, `DESIGN.md`, `UX-CONTRACT.md` e os guias de design do repositório definem os limites de adoção. Nenhuma interface externa foi reproduzida.

## Tokens e componentes

`src/app/workspace.css` introduz papéis semânticos de canvas, superfície, texto, borda, ação, sucesso, alerta, erro, informação, foco, espaçamento de 4 px, raio e elevação. As cores de marca existentes permanecem separadas desses papéis. Os tokens permitem adicionar uma camada de tema escuro depois, sem ativá-la agora. `#176B59` com branco é o par de ação principal já documentado com contraste 6,40:1; o dourado fica decorativo em superfícies claras.

| Família | Implementação e contrato atual |
| --- | --- |
| Botões | `Button` local e classes compartilhadas: primário, secundário, ghost, perigo; foco e disabled. |
| Inputs e formulários | `field`, `select`, `textarea`, `form-field`; labels persistentes e tratamento por fluxo. |
| Selects e filtros | Select HTML nativo conforme `UX-CONTRACT.md`; filtros existentes nos módulos mantidos. |
| Cards, badges e tabelas | `area-panel`, `area-metrics`, `badge`, `data-table`; papéis de superfície, borda e status ajustados. |
| Dropdown e tooltip | Menus de organização e conta com `details`; dica nativa `title` complementa os ícones da sidebar recolhida, cujo nome acessível é `aria-label`. |
| Dialogs e drawers | `Dialog` local permanece proprietário dos diálogos existentes; drawer mobile usa a mesma primitive Radix, com Escape e restauração de foco. |
| Toasts | Região de status do `DemoProvider` segue como contrato da demonstração; o shell operacional não inventa notificações. |
| Skeleton, vazio e erro | `Skeleton`, `area/loading.tsx`, `EmptyState` e `area/error.tsx` oferecem estados explícitos. |
| Ícones | Lucide existentes, com nome no link/botão e `aria-hidden` nos ícones decorativos. |

O header exibe caminho, título da rota e organização ativa. A sidebar agrupa os cinco módulos disponíveis, recolhe até 72 px e persiste somente um booleano visual. Um link de salto permite ir diretamente ao conteúdo. No mobile, o drawer contém todos os módulos, a troca de organização e a saída; três destinos frequentes ficam na navegação inferior. O link de administração aparece apenas após leitura server-side do registro de administrador; `/platform` continua protegida de forma independente. Busca global e notificações não foram adicionadas porque não existe implementação correspondente.

## Critérios verificados

Playwright Chromium, dados fictícios e sem credenciais: 1920×1080, 1366×768, 768×1024 e 390×844. Foram verificados ausência de overflow horizontal, título visível, drawer e Escape, restauração de foco, foco com contorno, recolhimento e persistência após reload, além da tela de login em mobile. Capturas em `docs/evidence/product-evolution-02/`. O teste usa viewport exata. A navegação autenticada de ponta a ponta, login/logout real, autorização entre tenants, leitor de tela, zoom 200%, contraste de todos os pares e todos os critérios WCAG 2.2 AA requerem ambiente descartável autenticado e revisão dedicada; não são declarados aprovados nesta fase.

`npm run lint`, `npm run typecheck`, `npm run build` e `npm run test` concluíram; a execução final do Vitest passou 23 arquivos e 59 testes. O primeiro `npm run test` concorreu com o servidor Playwright e o fixture Flask não iniciou; a execução isolada posterior passou. O teste Playwright novo passou 2 casos; dois testes existentes confirmaram o bloqueio de `/area` e `/platform` sem sessão. Em servidor de produção local, `/visual-test/area` respondeu 404 e `/area` redirecionou para login. O teste existente de fluxo completo não foi executado porque escreve nas capturas `docs/screenshots/dashboard-desktop.png` e `docs/screenshots/landing-mobile.png`, já alteradas antes desta fase.

## Próxima etapa

Revisar os módulos Pessoas, Cuidado, Automações e Comunicação individualmente com os tokens e componentes novos; executar auditoria WCAG com leitores de tela e zoom; testar login/logout e isolamento no ambiente sintético autenticado; comparar tipografia antes de aprovar novas fontes. Esses itens não alteram a autorização, os dados operacionais nem a infraestrutura nesta entrega.
