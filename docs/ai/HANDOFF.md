# Handoff entre agentes

Sobrescrever as seções ao concluir cada tarefa (skill `agent-handoff`). O histórico fica no git. Não registrar segredos nem dados pessoais.

## Agente anterior

Claude Code (Sonnet 5.5). Skills carregadas: `koinon-security`, `koinon-architecture`, `koinon-database`, `koinon-quality-assurance`, `koinon-design-system`, `agent-handoff`.

## Commit de referência

Base: `7415ac6` (AUTH-01B.3), CI aprovado: https://github.com/FelipeAlves4/koinon/actions/runs/48142960097 (registro do usuário). Entrega: commit `feat(auth): AUTH-01C.1 preflight`.

## Última entrega

AUTH-01C.1: guarda de emissor e revogação/idade no SQL, dois logouts, uma verificação Admin por requisição, override Firebase do compose de produção, ensaio de rollout, Playwright com mocks e evidências. Flags desligadas. Nada remoto foi alterado.

## Testes aprovados

- Local: Vitest 86; `typecheck`, `lint`; Pytest (5 de integração pulados), `ruff`, `mypy`; Playwright Firebase 14 (mocks).
- CI do `2507471`: `quality`, `infrastructure` e `isolated-sql` aprovados; `auth-stack-smoke` achou a corrida renovação × logout, corrigida em seguida.
- Só no CI (sem Docker/PostgreSQL local): testes SQL, `rollout_simulation.sh`, `test-firebase-compose.sh`, integração do broker. Conferir o run do push desta entrega.

## Decisões

- Revogação só no console Firebase não chega ao banco; não afirmar corte imediato.
- Firebase em deploy só com `KOINON_FIREBASE_HOMOLOGATION=true`.
- Sem cache de autorização entre requisições.

## Pendências

- AUTH-01C.2 (guia no preflight).
- Retenção da auditoria de identidade sem política.

## Arquivos prioritários

`docs/design/auth-01c1-preflight.md`, `scripts/deploy/check-config.sh`, `docker-compose.firebase.example.yml`.

## Próxima ação

Confirmar o CI desta entrega; depois, AUTH-01C.2 com o operador.

## Bloqueios

Operador humano, projetos de homologação, domínio HTTPS e, para Facebook, app da Meta.
