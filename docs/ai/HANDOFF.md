# Handoff entre agentes

Sobrescrever as seções ao concluir cada tarefa (skill `agent-handoff`). O histórico fica no git. Não registrar segredos nem dados pessoais.

## Agente anterior

Claude Code (Sonnet 5.5).

## Commit de referência

Base: `d0bab47` (AUTH-01B.2), CI aprovado: https://github.com/FelipeAlves4/koinon/actions/runs/48134779206 (segundo o registro do usuário). Entrega: commit `feat(auth): AUTH-01B.3 Firebase sessions and application integration`.

## Última entrega

AUTH-01B.3: adapter Firebase Admin, sessão SSR (ID token em cookie `HttpOnly`), rotas de sessão e vínculo, `getSessionUser()` em Next, Firebase nas rotas operacionais do Flask, rate limit, interface, migration `20261208210000_auth_01b3_session_identity.sql` e `docker-compose.firebase.example.yml`. Flags desligadas por padrão. Nada remoto foi alterado.

## Testes aprovados

- Local: Vitest 79; `typecheck`, `lint`, `next build`; Pytest 79 aprovados e 4 pulados; `ruff`, `mypy`.
- Só no CI (sem Docker local): `supabase/tests/auth_01b3_session.sql`, integração do broker, Compose e Playwright. Conferir o run do push desta entrega.
- Sem emulador e sem autenticação Firebase real: mocks, tokens sintéticos e claims injetadas.

## Decisões

- Sem session cookie Firebase, JWT próprio ou `service_role`; refresh token nunca vai ao servidor.
- Um provedor por vez; sessão Firebase inválida não cai para a conta Supabase.
- Logout Firebase revoga todos os dispositivos. Idade máxima de 12 h.
- Contas de senha exigem e-mail verificado. Sem merge de contas.
- `PyJWT` passou a 2.15.1 (exigência do `firebase-admin==7.8.0`).

## Pendências

- AUTH-01C (checklist no relatório B.3).
- Data API direta aceita ID token já emitido até 1 h após logout ou revogação só no Firebase.
- Telas novas sem teste de navegador nem revisão visual; retenção da auditoria sem política.

## Arquivos prioritários (AUTH-01C)

`docs/design/auth-01b3-implementation.md`, `src/lib/auth/`, `src/app/api/auth/firebase/`, `backend/app/infrastructure/firebase_admin_adapter.py`, `docker-compose.firebase.example.yml`.

## Próxima ação

Confirmar o CI desta entrega. Depois, AUTH-01C com o operador.

## Bloqueios

AUTH-01C exige operador humano: Project ID, provedores, service account, login do broker, Third-Party Auth, migrations e VPS (a rede do Compose base não tem saída externa).
