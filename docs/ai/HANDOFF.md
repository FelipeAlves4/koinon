# Handoff entre agentes

Sobrescrever as seções ao concluir cada tarefa (skill `agent-handoff`). O histórico fica no git. Não registrar segredos nem dados pessoais.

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
- Não executados: `supabase/tests/care_journey_step_options.sql` (incluído no CI) e `tests/phase03b3-auth.spec.ts` (ajustado para o modal).
- Evidências: `docs/evidence/ux-signup-modal-journeys/`.

## Decisões

- Ao entrar na etapa, a jornada passa para o responsável padrão, se ativo; sem responsável, continua com quem acompanha.
- No cadastro público, a primeira etapa mantém o responsável configurado no link (regra da Sprint 02).
- Publicar exige responsáveis ativos.

## Pendências

- Conferir o CI de `launch/ux-signup-modal-journeys`.
- Operador: migrations (agora cinco), logins, variáveis e homologação.
- Revisão LGPD. AUTH-01C.2.

## Próxima ação

Conferir o resultado do CI (inclui o SQL novo) e revisar o diff.

## Bloqueios

Número de teste, credenciais da Meta, aplicação hospedada e homologação Firebase dependem do operador.
