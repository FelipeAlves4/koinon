# Índice de Skills

A fonte canônica é `.agents/skills/<nome>/SKILL.md`, lida diretamente pelo Codex. O Claude Code usa adapters em `.claude/skills/<nome>/SKILL.md`, gerados por `node scripts/sync-claude-skills.mjs`. A procedência e as licenças das skills externas estão em `docs/agent-skills/README.md`.

## Prioridade das regras

1. Pedido explícito do usuário e restrições da tarefa.
2. Segurança, autorização e privacidade (`koinon-security`).
3. Requisito funcional, depois acessibilidade, depois arquitetura (`koinon-architecture`, `koinon-database`).
4. `DESIGN.md` e `UX-CONTRACT.md` (`koinon-design-system`).
5. Performance medida.
6. Helpers externos.
7. Preferência estética.

A documentação local do Next.js instalado prevalece sobre orientação genérica. Use só a skill que corresponde à tarefa.

## Koinon (próprias)

| Skill | Responsabilidade | Ativar quando | Não ativar / conflito |
|---|---|---|---|
| `koinon-architecture` | limites, fluxo de dados, ADR/C4 | decisão estrutural ou refatoração | auth/RLS → combinar com `koinon-security` |
| `koinon-security` | auth, RLS, tenant, dados pessoais, webhooks, IA | qualquer mudança que exponha dados ou faça operação privilegiada | prevalece sobre as demais |
| `koinon-database` | migrations, RLS, funções SQL, testes SQL em stack descartável | mudança em `supabase/` ou grants | UI ou Flask puro |
| `koinon-quality-assurance` | validação Vitest, Pytest, Playwright e a11y | antes de declarar algo verificado | não cria testes sem necessidade |
| `koinon-design-system` | UI, tokens, copy, a11y | trabalho visual ou de interação | prevalece sobre helpers visuais |
| `koinon-react-bits` | avaliar padrão React Bits | só quando pedido e com benefício concreto | nunca substitui o design system |
| `agent-handoff` | estado e handoff entre agentes | início de sessão; fim de tarefa com arquivos alterados | pergunta sem alteração |

## Externas (helpers subordinados)

| Skill | Responsabilidade | Ativar quando | Conflito |
|---|---|---|---|
| `vercel-react-best-practices` | performance React/Next | escrever ou revisar React/Next | validar com docs Next locais |
| `emil-design-eng` | detalhe de componente | polimento de interação | subordinada a `koinon-design-system` |
| `animate` | criar motion | adicionar animação pedida | oposta a `remove-animations` |
| `remove-animations` | subtrair motion | reduzir animação | oposta a `animate` |
| `review-animations` | auditar motion | só manual (`disable-model-invocation`) | — |
| `transitions-polish` | calibrar motion existente | ajustar animação existente | não cria efeitos novos |
| `animation-performance` | queda de frames | animação travando | — |
| `fix-layout-shift` | CLS | conteúdo pulando | — |
| `mobile-native` | web mobile | ajustes de toque e viewport | — |
| `break-ui` | dados extremos | só pedido exploratório (manual no Claude) | não altera produto |
| `learn-taste` | correções viram regras | só manual | não altera identidade sem aprovação |
| `playwright-cli` | validação interativa no navegador: fluxos, capturas, responsividade, teclado, console, estados de carga e erro, persistência | depois de cada implementação visual, antes de declarar a interface verificada (seção abaixo) | complementa `koinon-quality-assurance`, os testes Playwright e o CI; nunca os substitui |
| `design-taste-frontend` | landing e marketing | só pedido de marketing (manual no Claude) | scripts e navegação exigem opt-in; nunca substitui `DESIGN.md` |

## Validação no navegador (`playwright-cli`)

Ferramenta: `@playwright/cli` 0.1.25 (global; Playwright do projeto 1.65.1). Skill canônica em `.agents/skills/playwright-cli/` (adapter gerado). Configuração do projeto: `.playwright/cli.config.json` (Chromium pelo canal `msedge`). Saídas em `.playwright-cli/`, ignorada pelo git.

**Papel.** Depois de cada implementação visual, e antes de dizer que a interface foi verificada, inspecionar o resultado num navegador real. Complementa `koinon-quality-assurance`, a suíte Playwright em `tests/` e o CI: não os substitui, não os altera e não enfraquece nenhum teste. Se a inspeção achar uma regressão que merece prova permanente, propor um teste em `tests/` ao usuário em vez de gerar ou "curar" testes por conta própria (a referência `test-generation` da skill não se aplica sem pedido).

**Ambiente, em ordem de preferência.**
1. Local com dados sintéticos: `npm run dev` e as rotas `/visual-test/...` (só existem em desenvolvimento), ou a pilha descartável do CI.
2. VPS pelo túnel SSH em `https://localhost:8443`: **só com autorização específica do usuário para aquela sessão** e somente leitura (navegar, ler, capturar). Sem login com conta real, sem enviar formulários, sem ação que grave. A autorização não vale para sessões seguintes.
3. Nunca produção aberta, dados reais de membros ou o perfil pessoal do navegador.

**Proibido.** `attach --extension`, `attach --cdp` e qualquer ligação ao navegador do usuário; `--profile` apontando para perfil pessoal; `state-save`, `state-load` e `cookie-*`/`localstorage-*`/`sessionstorage-*` com sessões reais; imprimir ou colar cookies, tokens, senhas ou cabeçalhos de `requests`; ações destrutivas (excluir, arquivar, encerrar, enviar mensagem, publicar, desativar). Login só com as contas sintéticas do seed local, com a senha vinda do ambiente e nunca escrita em arquivo ou resposta. Sessão sempre nomeada (`-s=koinon-<tarefa>`) e encerrada com `close`; `delete-data` ao fim se houve `--persistent`.

**Roteiro mínimo (o que olhar e como).**

| Verificação | Comandos |
|---|---|
| Fluxo funcional | `open <url>`, `snapshot` ou `find "<texto>"`, `click`/`fill` por ref, novo `snapshot` |
| Captura | `screenshot --filename=.playwright-cli/<tela>-<largura>.png` (sem `--filename` ou com caminho solto a imagem cai na raiz do repositório). Evidência permanente só quando pedida, em `docs/evidence/<fase>/` |
| Responsividade | `resize 320 812`, `375`, `768`, `1280`, `1920`; `eval "document.documentElement.scrollWidth <= window.innerWidth"` deve dar `true`; `open --mobile` para emulação de toque |
| Teclado | `press Tab`, `Shift+Tab`, `Enter`, `Space`, `Escape`, setas; `eval "document.activeElement.outerHTML.slice(0,120)"` para saber onde está o foco; captura para conferir foco visível |
| Console | `console` e `console warning` depois do fluxo; qualquer erro ou aviso de hidratação é achado |
| Carga e erro | `route "**/<padrão>" --status=500` (ou `--body=`) para simular falha, conferir a mensagem na tela e remover com `unroute`; `requests` só para ver status e URL |
| Persistência | `reload`, comparar `eval "location.href"` e um novo `snapshot` (`--raw snapshot > antes.yml` e depois, `diff`); conferir que `org` e demais parâmetros continuam |
| Movimento reduzido | `set-reduced-motion reduce` e repetir o fluxo |

**Limites do resultado.** Isto é inspeção manual por um agente: não prova conformidade WCAG, não substitui leitor de tela nem aparelho real e não roda no CI. Reportar o que foi visto, os comandos usados e o que ficou sem medir.

## Plugins instalados no cliente (fora do repositório)

Não são copiados para `.agents/skills/` e podem não existir para outro agente. Todos são helpers (nível 6): `AGENTS.md`, `DESIGN.md`, `UX-CONTRACT.md` e as regras do Salmo23 prevalecem.

| Plugin | Finalidade no Salmo23 | Ativar quando | Limites |
|---|---|---|---|
| `frontend-design` (Anthropic) | evitar aparência genérica, hierarquia, microcopy, estados vazios e de erro | criar ou reformular UI de uma fase aprovada | não troca paleta, fontes nem identidade; "risco estético" e redesign exigem aprovação |
| Superpowers | processo: plano, TDD, revisão, verificação | trabalho de várias etapas | execução econômica: sem subagentes salvo pedido; não repete brainstorming de escopo já aprovado |
| Impeccable | roteiro manual de `critique`, `audit` e piso de qualidade | revisar o que foi construído | **binário e hooks não aprovados**: não executar; ler só a referência necessária |

### Ordem em tarefas visuais, sem redundância

1. `koinon-design-system` (sempre): o que é permitido.
2. `frontend-design`: uma leitura por sessão, antes de desenhar. Não somar `design-taste-frontend` nem `emil-design-eng` na mesma decisão (`design-taste-frontend` segue só para marketing pedido; `emil-design-eng` só para detalhe de interação).
3. Implementar com Superpowers.
4. Revisar uma vez pelo roteiro manual do Impeccable, se os arquivos estiverem instalados; senão, `docs/design/design-review.md`. Em 2026-12-09 os arquivos do Impeccable não foram encontrados neste computador.

Origin (hierarquia e painéis), Linear (navegação e produtividade) e Attio (pessoas e visões) são referências de experiência, nunca de identidade.
