# Handoff entre agentes

Sobrescrever as seções ao concluir cada tarefa (skill `agent-handoff`). O histórico fica no git. Não registrar segredos nem dados pessoais.

## 2026-12-08 · Auditoria UX e fase 0

- Relatório: `docs/design/ux-intelligence-audit-2026-12.md`. Só a fase 0 foi aprovada; as demais aguardam decisão.
- Fase 0: responsável no quadro de Cuidado é escolhido pelo nome (`list_signup_assignees`; sem a lista, só "Atribuir a mim"); mover etapa não grava mais uma escolha não confirmada. Mensagens sem "migration" (código do erro vai para o log do servidor). Roteiro em `docs/product/demo-roteiro-lancamento.md`.
- A lista por nome depende da migration `20261210120000` (Sprint 02).
- Testes: Vitest 108 passaram, `connect-ai.integration` não subiu o Flask (2 pulados); typecheck e lint limpos. Playwright e telas autenticadas não executados. Commit local, sem push.

## 2026-12-08 · UX: modal de novo link e opções por etapa nas jornadas

- Links de cadastro: "Novo link" e "Editar" abrem modal centralizado sobre o painel (que continua listando os links); Esc, overlay, X e Cancelar pedem confirmação se houver alteração; tela cheia no celular.
- Jornadas: o 06B já cobria criar do zero, nomes, ordem, quantidade, prazo, tarefa, duplicar e arquivar. Entraram responsável padrão e "Permitir mensagens" por etapa.
- Migration nova `20261213120000_care_journey_step_options.sql`, **não aplicada**. Aplicar antes de usar as duas opções; sem ela, salvar etapas que as usem é recusado e o restante funciona.
- A permissão de mensagens é só registro e orientação: nenhuma jornada envia nada e nenhum envio consulta essa marca hoje.

## Agente anterior

Claude Code (Sonnet 5.5).

## Commit de referência

Base: `017120d`. Branch `ux/signup-modal-journey-custom`, publicada também como `launch/ux-signup-modal-journeys` (o CI só roda em `launch/**`). Sem merge.

## Testes

- Local: `typecheck`, `lint`, Playwright `tests/signup-links.spec.ts` e `tests/journey-builder.spec.ts` (fixtures sintéticas).
- Vitest: 105 passaram; a suíte `connect-ai.integration` falhou por falta de `KOINON_TEST_PYTHON` (Flask sintético não subiu).
- Só no CI: `supabase/tests/care_journey_step_options.sql` e `tests/phase03b3-auth.spec.ts`.
- Evidências: `docs/evidence/ux-signup-modal-journeys/`.

## Decisões

- Ao entrar na etapa, a jornada passa para o responsável padrão, se ativo; sem responsável, continua com quem acompanha.
- No cadastro público, a primeira etapa mantém o responsável configurado no link (regra da Sprint 02).
- Publicar exige responsáveis ativos.

## Pendências

- CI verde no run 48214322934 de `5b3cb62` (quality, isolated-sql, infrastructure, auth-stack-smoke).
- Operador: migrations (agora cinco), logins, variáveis e homologação.
- Revisão LGPD. AUTH-01C.2.

## Próxima ação

Revisar o diff e decidir sobre PR/merge.

## Bloqueios

Número de teste, credenciais da Meta, aplicação hospedada e homologação Firebase dependem do operador.
