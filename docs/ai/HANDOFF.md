# Handoff entre agentes

Sobrescrever as seções ao concluir cada tarefa (skill `agent-handoff`). O histórico fica no git. Não registrar segredos nem dados pessoais.

## 2026-12-09 · Quadro de jornadas no Cuidado

- Jornadas personalizadas em lista e quadro por versão publicada; colunas são as etapas da versão, com contagem e filtros de responsável, situação e prazo. Transição só por `complete_care_journey_step`; recusa atualiza a tela. Quadro legado inalterado. Sem migration e sem RPC novo.
- A nota "mensagem permitida" das etapas virou anotação, sem sentido de autorização. O editor de jornadas ainda usa "Permitir mensagens", com explicação ao lado.
- Limites: consulta traz até 500 abertas e 100 encerradas (a tela avisa); versão atual de jornada arquivada aparece como "(anterior)".
- Plano e reatribuição (separada): `docs/superpowers/plans/2026-12-09-care-journey-board.md`. Capturas: `docs/evidence/care-journey-board/`.
- Fase 0, auditoria e nome (Salmo23 comercial, Koinon técnico) seguem como antes.

## 2026-12-09 · Skill `frontend-design`

Registrada em `docs/ai/SKILLS-INDEX.md` (finalidade, limites e ordem com Superpowers e Impeccable). Só documentação. Escopo de produto inalterado.

## Agente anterior

Claude Code (Sonnet 5.5).

## Commit de referência

Código validado: `0b87ff1`. Branch `ux/signup-modal-journey-custom`, publicada em `launch/ux-signup-modal-journeys`. Sem merge.

## Testes (2026-12-09)

- CI: https://github.com/FelipeAlves4/koinon/actions/runs/48221146180 · quatro jobs com sucesso; fluxo autenticado sintético 12/12 e Firebase simulado 14/14.
- Local: Vitest 119/119; Pytest 114 passaram e 7 pulados; ruff, mypy, typecheck, lint e build ok.
- Playwright local: 20 passaram, 12 autenticados pulados (sem Docker) e 1 falha em `flow.spec.ts` (demo, "visitante, cuidado, presença…") que passou na repetição. Já tinha oscilado antes; vale estabilizar.
- Larguras 320, 375, 768, 1280 e 1920 px sem rolagem de página. Teclado coberto na troca de visão e nas ações; sem leitor de tela nem aparelho real.
- `KOINON_TEST_PYTHON`: venv temporário 3.12 com `backend/requirements.txt`. As suítes Playwright regravam capturas em `docs/`; restaurar o que não for da tarefa.

## Hospedado (informado pelo usuário)

VPS em `017120d`; só falta a migration `20261213120000_care_journey_step_options.sql`. O quadro não depende dela; salvar responsável padrão e "Permitir mensagens" por etapa depende.

## Pendências

- Operador: `IMPECCABLE_BIN` em `.claude/settings.local.json` (os hooks de sessão ainda executam o binário).
- Reatribuição em jornada personalizada: revisar autorização antes de implementar.
- Número de teste da Meta, revisão LGPD, AUTH-01C.2.

## Próxima ação

Homologação na VPS pelo operador: aplicar a migration pendente antes de publicar a aplicação, com as flags como estão.

## Bloqueios

Número de teste, credenciais da Meta e homologação Firebase dependem do operador.
