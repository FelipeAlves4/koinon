# Handoff entre agentes

Sobrescrever as seções ao concluir cada tarefa (skill `agent-handoff`). O histórico fica no git. Não registrar segredos nem dados pessoais.

## Agente anterior

Claude Code (Opus 5.5).

## Commit de referência

Base: `33ac91d` (`ci: check Claude skill adapters are in sync`). Entrega: commit `feat(auth): AUTH-01B.2 least-privilege identity broker and verified linking`.

## Última entrega

AUTH-01B.2 implementada para stack descartável. Firebase continua desativado e nenhum issuer foi habilitado. Inclui a migration `20261208190000_auth_01b2_identity_broker.sql` (papel `koinon_identity_broker`, 6 funções `SECURITY DEFINER`, desafios e auditoria), o serviço, o adapter, as rotas e o CLI Flask, além de testes e CI. Detalhes em `docs/design/auth-01b2-implementation.md`. O ADR 0015 e o contrato de autenticação ganharam um adendo.

## Testes aprovados

- CI da base multiagente `33ac91d`: https://github.com/FelipeAlves4/koinon/actions/runs/48129326983 (aprovado, segundo o registro do usuário).
- Local (venv Python 3.14): `pytest -c backend/pyproject.toml backend/tests` deu 63 aprovados e 4 pulados (integração sem stack). `ruff check backend` e `mypy --config-file backend/pyproject.toml backend/app` também aprovados.
- Ficaram só para o CI (não há Docker local): `supabase/tests/auth_01b2_identity.sql` e `backend/tests/test_identity_broker_integration.py` no job `auth-stack-smoke`. Resultado: conferir o run do push desta entrega.
- Não houve homologação Firebase real. Os testes usam tokens sintéticos e fakes.

## Decisões

- Sem `service_role`: o login criado pelo operador é membro só de `koinon_identity_broker`, e o adapter recusa superuser, BYPASSRLS e membros de `service_role`/`postgres`/`supabase_admin`.
- Sem merge: um Firebase provisionado sozinho não se vincula a uma conta Supabase (`conflict`).
- O issuer Firebase precisa existir em `identity_issuers`, mas fica `enabled=false` até AUTH-01C.
- `UnavailableFirebaseAccountAdmin` é o padrão: todos os fluxos falham fechados (503) até existir o adapter real.
- Nova dependência: `psycopg[binary]==3.3.4`.

## Pendências

- Adapter Firebase Admin real (claims, `tokensValidAfter`, revogação), com credencial mínima, em AUTH-01C.
- Rate limit por IP e no provisionamento; política de retenção da auditoria.

## Arquivos prioritários (AUTH-01B.3)

`docs/design/auth-01b2-implementation.md`, `backend/app/application/identity.py`, `backend/app/presentation/identity.py`, `supabase/migrations/20261208190000_auth_01b2_identity_broker.sql`, `docs/architecture/contracts/authentication.md`.

## Próxima ação

Confirmar o CI desta entrega. Depois, planejar AUTH-01B.3 (sessões Next/Flask/Connect) sem habilitar Firebase.

## Bloqueios

A homologação real depende de AUTH-01C (Project ID real, gateway Third-Party Auth, adapter Admin, login do broker e cerimônia de chaves), que exige operador humano.
