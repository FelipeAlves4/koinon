# Procedimento operacional · Direitos do titular e publicação de versões

Uso interno. Não executar nada em produção sem aprovação do responsável pelo tratamento. Os exemplos de SQL são para o **banco local descartável** ou para migration revisada.

## 1. Entrada dos pedidos
- Titular com conta: `/meus-dados` (RPC `submit_data_subject_request`). A identidade é a da sessão. Limite de 5 pedidos abertos por pessoa, 1 aberto por tipo+escopo+igreja.
- Titular **sem** conta: **canal público não definido** (pendência 1.2). Não existe formulário público: evita-se coletar dados de quem não pode ser verificado.

## 2. Três situações (não confundir)
| Escopo | Controlador | O que fazer |
|---|---|---|
| `account` | Salmo23 | Verificar identidade (sessão); concluir exportação/eliminação/anonimização da conta (`auth.users`, vínculos). Manter a prova de aceite (hash/versão/hora; `user_id` fica nulo ao eliminar a conta). |
| `church_link` | Igreja + Salmo23 | Desativar o vínculo (`organization_memberships.active = false`) com a igreja. **Não apaga** os registros da igreja. |
| `organization_records` | **Igreja** | Marcar `awaiting_controller` e encaminhar à igreja. A igreja decide; o Salmo23 executa a instrução (anonimizar/arquivar/eliminar a pessoa) com auditoria. |

## 3. Passos
1. Administrador da plataforma analisa em ordem: `received` → `identity_verification` → `in_review` → (`awaiting_controller`) → `completed` ou `denied`, via `public.platform_update_data_subject_request(id, status, nota)`. Concluir e negar exigem nota. Toda mudança gera evento imutável.
2. Antes de qualquer eliminação irreversível: confirmar identidade, escopo, retenção legal e impacto sobre terceiros; preferir **anonimizar ou bloquear** quando eliminar apagaria registros que a igreja deva manter; fazer backup/restauração de teste quando a operação for destrutiva.
3. Registrar a medida concreta na nota (sem dados pessoais desnecessários).
4. Backups: o dado eliminado permanece até o backup expirar (`[A DEFINIR]`).

## 4. Preservação
Mantém-se apenas o que tem justificativa: aceite (versão, hash, hora), eventos do pedido, auditoria exigida por lei. `[A DEFINIR: prazos]`.

## 5. Lacunas conhecidas
Sem tela administrativa de atendimento (o RPC existe; falta UI), sem exportação automática, sem rotinas de retenção.

## 6. Publicar uma versão (após aprovação jurídica)
1. Ajustar `status: "published"` e `effectiveDate` no arquivo do documento (o hash do texto não muda).
2. Copiar o SHA-256 mostrado no rodapé da página do documento.
3. Criar uma migration nova (nunca editar a existente), por exemplo:

```sql
insert into public.legal_document_versions (document, version, content_hash, effective_at, material, acceptance_kind)
values ('terms', '1.0.0', '<sha256>', '<AAAA-MM-DD>T00:00:00-03:00', true, 'terms_acceptance'),
       ('privacy', '1.0.0', '<sha256>', '<AAAA-MM-DD>T00:00:00-03:00', true, 'privacy_acknowledgement'),
       ('cookies', '1.0.0', '<sha256>', '<AAAA-MM-DD>T00:00:00-03:00', true, null);
```
4. Mudança editorial/visual: nova linha com `material = false` (ninguém repete o aceite). Mudança material: `material = true`.
5. Só depois de aplicada (por quem tem autorização) os usuários passam a ver `/aceite`. **Não aplicar em produção sem pedido explícito.**
