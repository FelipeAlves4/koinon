# Handoff entre agentes

Sobrescrever as seções ao concluir cada tarefa (skill `agent-handoff`). O histórico fica no git. Não registrar segredos nem dados pessoais.

## 2026-12-09 · Consolidação da fase 0 (auditoria de UX)

- Fase 0 aprovada: responsável no quadro de Cuidado escolhido pelo nome (`list_signup_assignees`; sem a lista, só "Atribuir a mim"), mensagens sem "migration", roteiro em `docs/product/demo-roteiro-lancamento.md`.
- Auditoria e plano: `docs/design/ux-intelligence-audit-2026-12.md`.
- Salmo23 é o nome comercial; Koinon é o nome técnico. Sem rebranding.
- Impeccable: `.impeccable/config.local.json` (local, ignorado pelo git) desliga o hook. O binário externo não está aprovado; ver Pendências.

## Agente anterior

Claude Code (Sonnet 5.5).

## Commit de referência

Código validado: `fb19541` (inclui `941fe2a`). Branch `ux/signup-modal-journey-custom`, publicada em `launch/ux-signup-modal-journeys`. Sem merge.

## Testes (2026-12-09)

- CI: https://github.com/FelipeAlves4/koinon/actions/runs/48218242795 · quality, isolated-sql, infrastructure e auth-stack-smoke com sucesso; fluxo autenticado sintético 11/11 e Firebase simulado 14/14.
- Local: Vitest 110/110; Pytest 114 passaram e 7 pulados (sem banco descartável); ruff, mypy, typecheck, lint, build e adapters ok.
- Playwright local: 15 passaram e 11 pulados (autenticado: sem Docker aqui). Os 4 de `flow.spec.ts` falharam na primeira execução com o Supabase esvaziado e passaram na repetição com endereço local fictício. Firebase simulado 14/14.
- Python local: venv temporário 3.12 com `backend/requirements.txt` (o CI usa 3.13). `KOINON_TEST_PYTHON` deve apontar para o `python.exe` desse venv.
- As suítes Playwright regravam capturas em `docs/`; restaurar com `git checkout -- docs/evidence docs/screenshots`.

## Pendências

- Operador: definir `IMPECCABLE_BIN` (executável vazio) em `.claude/settings.local.json`; sem isso o hook ainda executa o binário, que apenas lê a configuração.
- Kanban de jornadas personalizadas e reatribuição (seção 11 da auditoria).
- Operador: cinco migrations, logins, variáveis e homologação do número da Meta.
- Revisão LGPD. AUTH-01C.2.

## Próxima ação

Homologação na VPS pelo operador: aplicar as migrations no banco de homologação antes de publicar a aplicação, com as flags desligadas.

## Bloqueios

Número de teste, credenciais da Meta, aplicação hospedada e homologação Firebase dependem do operador.
