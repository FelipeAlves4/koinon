# Versionamento de jornadas Care

Status: **proposto; precisa de implementação 06B** · 2026-12-08

## Ciclo de vida

`rascunho → publicada → arquivada` é o ciclo da definição. Uma publicação cria uma versão numerada imutável. Nova edição cria ou atualiza um rascunho sem alterar a versão ativa. Arquivar impede novas entradas, mas não apaga instâncias nem versões referenciadas.

## Snapshot

Cada versão registra organização, definição, sequência, autor, data de publicação, hash canônico e snapshot JSON validado. O snapshot contém nome e descrição públicos da jornada, etapas ordenadas, prazo default relativo à entrada/avanço, regras de avanço explicitamente permitidas e ações tipadas. Não contém pessoa, notas, consentimento individual ou renderizações com PII.

Cada instância Care vinculada registra `definition_version_id` imutável. A etapa atual referencia uma etapa da versão. Edições/publicações posteriores só afetam novas entradas. Para alterar uma execução existente, o usuário deve fazer migração explícita e auditada com prévia de diferenças; isso fica fora de 06B inicial.

## Ações inicialmente permitidas

- `care_task.create`: título curto validado, prioridade allowlist, prazo relativo limitado e responsável `membro_atual`/usuário ativo da organização. Persiste em `care_tasks` pela regra autorizada atual.
- `care.step.wait_manual`: espera uma conclusão humana registrada por Care.
- `care.step.advance`: transição para o próximo passo após a condição configurada e autorizada.
- `communication.prepare_review`: somente rascunho/revisão com consentimento rechecado; não envia na fase 06.

Parâmetros desconhecidos ou ação desativada impedem publicação; dados de formulário não podem fornecer ID de organização, responsável ou pessoa sem validação server-side.

## Compatibilidade/migração

As jornadas atuais em `public.journeys` e as seis etapas fixas existentes permanecem válidas. Instâncias legadas têm `definition_version_id` nulo e continuam usando a UI/mutação legada até uma migração explícita. Não inferir versão por nome/etapa, não renumerar IDs e não reescrever histórico. A migration nova deve ser aditiva, FK composta `(organization_id, id)`, e ter rollback/documentação sem excluir informação legada.

## Invariantes

1. Uma versão publicada é somente leitura, inclusive via grants/RLS.
2. Uma instância tem exatamente um tenant e uma versão publicada do mesmo tenant ou é legada (nulo).
3. Mudar versão corrente da definição não atualiza instâncias.
4. Uma ação com chave de idempotência só pode produzir um efeito persistido por instância/etapa/ação.
5. Falha de versão/snapshot deixa instância inalterada e gera auditoria mínima sem conteúdo pastoral.
