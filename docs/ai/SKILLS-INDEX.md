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
| `design-taste-frontend` | landing e marketing | só pedido de marketing (manual no Claude) | scripts e navegação exigem opt-in; nunca substitui `DESIGN.md` |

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
