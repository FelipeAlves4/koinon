# Handoff entre agentes

Sobrescrever as seções ao concluir cada tarefa (skill `agent-handoff`). O histórico fica no git. Não registrar segredos nem dados pessoais.

## Agente anterior

Claude Code (Sonnet 5.5). Skills: `koinon-architecture`, `koinon-security`, `koinon-database`, `koinon-design-system`, `koinon-quality-assurance`, `agent-handoff`.

## Commit de referência

Base: `3593869`. Entrega: commit `feat(people): public signup links with QR codes` na branch `launch/forms-qr-mvp`.

## Última entrega

Launch Sprint 02: links de cadastro em Pessoas, página pública `/f/{endereço}`, QR local, gateway Flask com papel `koinon_forms_gateway`. Uma migration aditiva. Nada remoto foi alterado.

## Testes aprovados

- Local: Vitest 98, `typecheck`, `lint`, build, Pytest, ruff, mypy, Playwright `tests/signup-links.spec.ts` (2).
- SQL e fluxo autenticado: somente no CI da branch (conferir o run do commit).

## Decisões

- Submissão por Next → Flask → duas funções SQL; sem `anon` e sem `service_role`.
- Ator de sistema sem login; responsável vem do link publicado.
- Dados de pessoa identificada nunca são sobrescritos; dúvida vai para revisão.
- Desligado por padrão (`KOINON_PUBLIC_FORMS_ENABLED`).

## Pendências

- Operador: migrations 06B e Sprint 02, login do gateway, variáveis (ver o relatório).
- Revisão LGPD do texto e da retenção. AUTH-01C.2.

## Arquivos prioritários

`docs/design/launch-sprint-02-forms-qr.md`, `supabase/migrations/20261210120000_forms_signup_links.sql`, `src/components/signup-links-panel.tsx`, `backend/app/presentation/signup.py`.

## Próxima ação

Planejar a aplicação hospedada com o operador.

## Bloqueios

Aplicação hospedada e homologação Firebase dependem do operador.
