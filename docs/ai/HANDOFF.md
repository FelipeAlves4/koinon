# Handoff entre agentes

Sobrescrever as seções ao concluir cada tarefa (skill `agent-handoff`). O histórico fica no git. Não registrar segredos nem dados pessoais.

## 2026-12-08 · Sprint 03, revisão pós-CI

- CI corrigido: fixture de telefone e regex `{1,512}` (limite do Postgres é 255) em `20261212120000` (migration ainda não aplicada em lugar nenhum).
- Revisão: modelo recadastrado com outra finalidade ou corpo não é enviado; 131050 pelo webhook descadastra marketing; sem nova tentativa após desconexão.
- Deploy: `KOINON_WHATSAPP_DISPATCH` liga o override nos scripts; segredos em `whatsapp-worker.env`; envio real exige `KOINON_WHATSAPP_REAL_SENDING=true`; rollback remove o worker. Detalhes em `docs/design/launch-sprint-03-whatsapp.md`.
- CI: run 48204394947 de `b5cdb87` com os quatro jobs verdes (quality, isolated-sql, infrastructure, auth-stack-smoke).
- Próximo (operador): migrations, logins, ambiente e homologação em mock; nada foi aplicado remotamente nem enviado.

## Agente anterior

Claude Code (Sonnet 5.5).

## Commit de referência

Base: `8ba34bf`. Entrega: branch `launch/whatsapp-commercial-mvp`.

## Última entrega

Launch Sprint 03: central de disparos WhatsApp (Cloud API), duas migrations, worker dedicado com provedor mock por padrão, webhook encaminhado ao Flask e revisão manual de jornada para pessoa já cadastrada. Nada remoto foi alterado e nada foi enviado.

## Testes aprovados

- Local: Vitest, Pytest, ruff, mypy, `typecheck`, `lint`, build, Playwright `tests/whatsapp-center.spec.ts` e `tests/signup-links.spec.ts`.
- SQL, concorrência, fluxo mock no banco e Compose: somente no CI da branch.
- Local no Windows: `KOINON_TEST_PYTHON` precisa apontar para um Python com `backend/requirements.txt`; o primeiro teste de integração a frio pode estourar o tempo de subida do Flask.

## Decisões

- O banco é a fila; Celery só dispara o processamento.
- Resultado incerto nunca é reenviado.
- Token só entra pelo CLI do operador, cifrado; o navegador nunca envia número ou credencial.
- Finalidade vem do modelo; marketing não usa consentimento de acolhimento.

## Pendências

- Operador: migrations, logins, variáveis, override de Compose e homologação (ver o relatório).
- Revisão LGPD. AUTH-01C.2. Sincronização de modelos e retenção de eventos.

## Arquivos prioritários

`docs/design/launch-sprint-03-whatsapp.md`, `supabase/migrations/20261212120000_whatsapp_messaging.sql`, `backend/app/application/whatsapp.py`, `backend/app/infrastructure/whatsapp.py`, `src/components/whatsapp-center.tsx`.

## Próxima ação

Planejar a aplicação hospedada e a homologação com o operador.

## Bloqueios

Número de teste, credenciais da Meta, aplicação hospedada e homologação Firebase dependem do operador.
