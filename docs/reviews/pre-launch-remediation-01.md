# SALMOS23 — remediação pré-lançamento 01

**Base:** `18f7d3fe8da5c5122e98bd44a04307246da848d6` · **Branch:** `launch/pre-launch-remediation-01` · **Escopo:** somente A2, A3 e A4 de `review/pre-launch-technical-01` (`9857ff3`). Sem PX 06, checkout, cobrança, WhatsApp real, merge ou deploy.

## Causas e correções

| Achado | Causa comprovada | Correção |
| --- | --- | --- |
| A2, jornada | `enroll_care_journey` retorna o UUID da instância existente na mesma definição; a UI tratava todo retorno bem-sucedido como criação. | Migration aditiva inclui `enrollment_request_id` e RPC `enroll_care_journey_result`, com trava transacional por chave de solicitação. Retorna `created`, `already_enrolled` ou `idempotent_retry` conforme o registro persistido; definição diferente aberta continua erro. A ação valida o resultado e a UI anuncia, respectivamente, “Pessoa inserida”, “Esta pessoa já está” ou “Esta solicitação já foi concluída”. Falha real mantém aviso de erro. A RPC antiga preserva o retorno UUID para outros chamadores. |
| A3, cadastro manual | Consulta de e-mail/telefone precedia `save_person`, em transações separadas; não havia coordenação concorrente. | `save_person_checked` valida gestor, organização e pessoa; normaliza `lower(trim(email))` e `trim(phone)`; toma a mesma trava transacional por organização do formulário público; pesquisa contato e insere sob a trava. Sem contato não há bloqueio. Um contato já usado, inclusive em ficha arquivada, gera revisão na UI. “Cadastrar mesmo assim” continua permitido para compartilhamento legítimo. Nenhuma ficha é mesclada ou excluída. |
| A4, Perfil | `SectionNav` não recebia `current` e a asserção de `aria-current` engolia falhas. | A navegação acompanha `location.hash`, com padrão “Visão geral”; o E2E exige `aria-current="location"` após Enter e após Voltar. O portão do axe não mudou. |

**Regra de duplicidade existente:** contato é indício, não identidade única. O formulário já oferecia confirmação expressa para cadastrar outra pessoa com o mesmo contato; o cadastro público usa nome completo e contato para identificar uma ficha e separa casos ambíguos para revisão. Por isso não foi criada `UNIQUE` em telefone/e-mail. O cadastro manual permanece um fluxo de revisão e confirmação por gestor. A RPC antiga `save_person` continua disponível para chamadores legados autorizados; a atomicidade garantida aqui é a do fluxo manual `save_person_checked` em relação a ele próprio e ao formulário público que usa a mesma trava. Essa limitação impede alegar unicidade global de contatos.

## Arquivos alterados

- Banco: `supabase/migrations/20261216120000_pre_launch_remediation_01.sql` (aditiva), `supabase/tests/pre_launch_remediation.sql`, `supabase/tests/manual_person_concurrency.sh`, `supabase/tests/care_journey_concurrency.sh`.
- Interface e ações: `src/app/area/jornadas/actions.ts`, `src/app/area/pessoas/actions.ts`, `src/components/journey-instances.tsx`, `src/components/ui/tabs.tsx`.
- Testes/CI/documentação: `tests/px05-journeys-persisted.spec.ts`, `tests/px05-keyboard-auth.spec.ts`, `.github/workflows/ci.yml`, `docs/design/product-experience-05.md`, este relatório e `docs/ai/HANDOFF.md`.

## Testes e evidências

- **Local:** `npm test -- --run src/components/ui/ui.test.tsx` — 15 passaram. `npx eslint` nos seis arquivos TS/TSX alterados — passou. `npm run typecheck` parou em `src/components/signup-qr.tsx` porque o `node_modules` disponível neste host não contém `qrcode-generator`; não é falha atribuída à remediação. Não há Docker, Supabase CLI ou `psql` locais; nenhuma migration foi aplicada fora do CI.
- **Banco descartável no CI:** `pre_launch_remediation.sql` passou após a aplicação local das migrations no runner. Ele exige três resultados de jornada, um histórico e uma tarefa, normalização, compartilhamento confirmado, arquivadas, ausência de contato, isolamento entre organizações e negação por papel. `care_journey_concurrency.sh` registrou um `created`, um `idempotent_retry`, uma jornada e uma tarefa após requisições paralelas. `manual_person_concurrency.sh` registrou um `saved`, um `duplicate` e uma pessoa persistida. As contagens foram consultadas diretamente no PostgreSQL descartável. Os testes de corrida prévios de jornada, cadastro público e WhatsApp também passaram.
- **Interface no CI:** `px05-journeys-persisted.spec.ts` passou exigindo a mensagem da segunda inscrição, ausência de alerta e um cartão; `px05-keyboard-auth.spec.ts` passou exigindo `aria-current` ao entrar e voltar. O axe manteve `KOINON_AXE_GATE=true` e o passo autenticado passou.
- **[CI do código corrigido, commit `91dcff8`](https://github.com/FelipeAlves4/koinon/actions/runs/48609742012):** quatro jobs concluídos com sucesso: `isolated-sql`, `quality`, `infrastructure` e `auth-stack-smoke`. O job `quality` inclui instalação limpa, typecheck, lint e build. Este relatório e o HANDOFF foram atualizados depois dessa execução; a atualização documental não modifica o código validado.

## Limites e decisão

Os novos testes de concorrência e o fluxo E2E autenticado passaram somente no ambiente descartável do CI. A migration não foi aplicada em banco remoto. Contatos compartilhados continuam possíveis com confirmação explícita; registros sem contato não são automaticamente conciliáveis. Uma chamada direta a `save_person` legado por gestor autorizado não passa pela nova revisão de contato; eventual unificação dos outros caminhos de criação requer decisão própria e não foi ampliada nesta remediação. A validação não prova comportamento sob carga de produção nem desempenho em aparelho real.

**GO/NO-GO:** **GO para considerar concluída a remediação A2/A3/A4 e seguir para validação humana**. **NO-GO comercial** permanece conforme a revisão independente: checkout, pagamento, operação, privacidade e WhatsApp real não fazem parte desta entrega. Esta decisão não inicia nem autoriza PX 06.
