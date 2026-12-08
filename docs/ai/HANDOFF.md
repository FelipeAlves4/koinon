# Handoff entre agentes

Sobrescrever as seções ao concluir cada tarefa (skill `agent-handoff`). O histórico fica no git. Não registrar segredos nem dados pessoais.

## Agente anterior

Claude Code (Opus 5.5) assumiu do OpenAI Codex, que atingiu o limite semanal.

## Commit de referência

Base: `5473898` (`chore(ai): add multi-agent foundation and Claude Code adapters`), sobre `6729214`. Entrega: commit `ci: check Claude skill adapters are in sync`.

## Última entrega

- Codex: AUTH-01B.1 concluída (resolvedor canônico, FKs para `identities`, autorização migrada e testes em stack descartável).
- Claude: base multiagente com `CLAUDE.md`, `docs/ai/*`, adapters `.claude/skills/` gerados por `scripts/sync-claude-skills.mjs` e as novas skills `agent-handoff` e `koinon-database`. O CI (job `quality`) agora roda `node scripts/sync-claude-skills.mjs --check` logo após o setup do Node. Nenhuma lógica operacional foi alterada.

## Testes aprovados

- CI da base `6729214`: https://github.com/FelipeAlves4/koinon/actions/runs/48114286153 (aprovado, segundo o registro do usuário).
- Esta entrega: `node scripts/sync-claude-skills.mjs --check` e `git diff --check` locais. Resultado do CI desta entrega: conferir o run do push. Testes de app não foram executados, porque não houve mudança de código operacional.

## Decisões

- `.agents/skills/` é a fonte canônica. `.claude/skills/` contém só adapters ponteiro gerados, sem cópia e sem symlink (`core.symlinks=false` no Windows).
- `CLAUDE.md` importa só `AGENTS.md`. Os `docs/ai/*` são lidos sob demanda.
- `break-ui` e `design-taste-frontend` ficam manuais no Claude (`disable-model-invocation`), como o `AGENTS.md` já restringe.
- Nenhum MCP ou plugin foi instalado. Recomendações em `docs/ai/TOKEN-POLICY.md`.

## Pendências

- Nenhuma da base multiagente.

## Arquivos prioritários (AUTH-01B.2)

`docs/design/auth-01b-implementation.md`, `docs/architecture/adr/0015-canonical-identity.md`, `docs/architecture/contracts/authentication.md`, `supabase/migrations/*auth_01b1*`, `supabase/tests/auth_01b1_identity.sql` e o job `auth-stack-smoke` em `.github/workflows/ci.yml`.

## Próxima ação

Planejar AUTH-01B.2 (provisionamento e vínculo verificado) sem habilitar Firebase.

## Bloqueios

A homologação real depende de AUTH-01C (Project ID real, gateway Third-Party Auth e cerimônia de chaves), que exige operador humano.
