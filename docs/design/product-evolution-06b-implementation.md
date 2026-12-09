# Product Evolution 06B: construtor de jornadas (MVP)

2026-12-08 · branch `launch/journey-builder-mvp` · base `5d30a7a` · ADR 0014

## Entregue

- `/area/jornadas`: lista, criação, edição, duplicação, arquivamento e quatro modelos revisáveis (novos visitantes, novos membros, discipulado, batismo). Abrir um modelo não grava nada.
- Editor vertical: nome, descrição, até 20 etapas, orientação, prazo relativo (0 a 365 dias), tarefa opcional, mover para cima/baixo, prévia, salvar rascunho e publicar com confirmação.
- Cuidado e perfil da pessoa: inserção manual, etapa atual, prazo, concluir etapa e encerrar.
- Dashboard: jornadas personalizadas com prazo em "Próximos acompanhamentos"; as tarefas criadas entram nas filas existentes.

## Modelo de dados

Migration aditiva `20261209150000_care_journey_builder.sql`:

- `care_journey_definitions` (rascunho com `revision`), `care_journey_versions` (snapshot imutável com hash) e `care_journey_definition_audit_log`.
- A instância continua em `public.journeys`, com `definition_version_id` e `current_step_id`. `stage` fica nulo só nas jornadas versionadas. O histórico usa `care_journey_history`; as tarefas usam `save_care_task`.
- RLS: leitura só para gestor ativo; nenhuma escrita direta. Toda escrita é por RPC, com identidade canônica.

### Decisões de implementação (unicidade aprovada em 2026-12-08, registrada no ADR 0014)

- A unicidade por pessoa virou duas: uma jornada legada e, no máximo, uma jornada personalizada aberta. Depois de concluída ou encerrada, a pessoa pode entrar de novo. Jornadas legadas não são convertidas.
- Concluir etapa é manual. Não há worker, agendador, mensagem nem IA. A tarefa criada é concluída separadamente.
- Concorrência: rascunho por `revision`; publicação idempotente pelo hash; entrada idempotente por índice único; conclusão exige o ID da etapa vista pelo operador.

## Contrato para Forms e QR (próxima sprint)

- O formulário referencia a **definição** (`definition_id`); a submissão resolve `current_version_id` no servidor e recusa definição arquivada ou sem versão.
- `enroll_care_journey` exige gestor autenticado e **não** serve para a rota pública. A função pública estreita descrita em `docs/architecture/contracts/forms-qr.md` deve reutilizar a mesma inserção (índice único, `open_journey_step`, histórico), extraída para uma função interna com ator de sistema validado.
- Pendente de decisão: ator registrado no histórico e na tarefa (hoje `actor_user_id` e `created_by` exigem identidade) e responsável padrão.

## Aplicação em ambiente hospedado (não executada)

1. Migration **antes** do deploy da aplicação: sem ela, Cuidado e perfil deixam de ler jornadas.
2. A migration toma `ACCESS EXCLUSIVE` em `public.journeys` durante colunas, constraint e índices.
3. Depois de existir jornada versionada, a versão anterior da aplicação quebra no perfil dessa pessoa (`stage` nulo). Para voltar atrás, usar correção adiante ou remover o acesso à tela; não apagar dados.

## Validação

- Vitest, `typecheck`, `lint` e build locais.
- Playwright local `tests/journey-builder.spec.ts` (fixture sintética): desktop, 390 px, 320 px, teclado, foco, validação. Evidências em `docs/evidence/product-evolution-06b/`.
- Só no CI (sem PostgreSQL local): `supabase/tests/care_journey_builder.sql` (publicação, versões, papéis, duas organizações, IDs trocados), `care_journey_concurrency.sh` e o fluxo autenticado em `tests/phase03b3-auth.spec.ts`.
- Não medido: leitor de tela, contraste automatizado e uso em aparelho real.

## Backlog

Migrar uma instância para outra versão; escolher responsável na inserção e por etapa; gatilhos (visitante, formulário, QR); avanço automático e lembretes; paginação (a lista de jornadas abertas mostra até 200) e busca de pessoas na inserção; métricas por jornada; ferramentas do Connect para jornadas personalizadas.

## Opções por etapa (2026-12-08)

Migration `20261213120000_care_journey_step_options.sql` (não aplicada). Cada etapa aceita `assigneeId` (responsável padrão) e `allowMessages`; as chaves só são gravadas quando definidas, então rascunhos e versões anteriores não mudam. Substitui o item "responsável por etapa" do backlog.

- Ao entrar na etapa, a jornada (e a tarefa) passa para o responsável padrão ativo, com registro no histórico.
- O cadastro público não passa por `open_journey_step`: a primeira etapa usa o responsável do link.
- `allowMessages` não dispara nem libera envio. Uma automação futura por etapa deve usar o outbox existente e o consentimento por canal e finalidade.
