# Contrato de eventos — Care e Flow

Status: **proposto; nenhum evento novo habilitado** · 2026-12-08

## Envelope

Eventos internos futuros devem ser gravados na mesma transação da alteração de domínio ou numa outbox transacional vinculada a ela. O envelope contém apenas:

```json
{
  "event_id": "UUID",
  "event_type": "care.journey.entered.v1",
  "organization_id": "UUID",
  "subject_id": "UUID",
  "occurred_at": "RFC3339 UTC",
  "actor_user_id": "UUID ou null para evento de sistema validado",
  "source": "care.rpc | flow.processor",
  "schema_version": 1
}
```

O payload não inclui nome, telefone, email, notas pastorais nem conteúdo de mensagem. O consumidor carrega apenas os campos estritamente necessários usando a mesma organização e autorização de escopo restrito.

## Eventos candidatos

| Tipo | Produtor candidato | Situação |
|---|---|---|
| `care.journey.entered.v1` | RPC de entrada Care | Manual após 06B; nunca emitido pelo browser diretamente |
| `people.visitor.registered.v1` | RPC autorizada de People | Bloqueado até contrato/garantia transacional |
| `care.task.completed.v1` | RPC de status Care | Bloqueado até transição idempotente e política aprovada |
| `people.status.changed.v1` | RPC People | Bloqueado; mudança de status não implica consentimento nem matrícula automática |
| `forms.submitted.v1` | endpoint público Forms | Próxima evolução; não implementado nesta fase |
| `care.step.due.v1` | varredura durável de prazos | Bloqueado até scheduler/claim/recovery aprovados |

## Regras do consumidor

- Rejeitar UUIDs ausentes, tenant não resolvido, tipo/versão desconhecidos e payload acima dos limites.
- Validar a organização no banco e a relação do sujeito com a organização; nunca confiar em tenant/person IDs do produtor sem conferir.
- Deduplicar por `(organization_id, event_id)` e por chave de efeito `(organization_id, instance_id, version_id, step_id, action_id)` sob constraint única.
- Fazer claim concorrente com lock skip-locked ou semântica equivalente, lease temporal, limite de tentativas e próximo horário com backoff; falha terminal requer estado/alerta revisável. Não registrar payload pessoal na mensagem de erro.
- Cancelar impede ações futuras ainda não iniciadas; não promete desfazer efeitos já confirmados.
- Tarefa é escrita por contrato existente de Care e refletida no dashboard/People; nenhum contato externo ocorre.
- `communication_outbox` atual não é uma outbox genérica e mantém apenas a semântica de mensagem. Não compartilhar sua tabela/estados com execução de jornada.

## Não escopo

Sem execução de SQL, JavaScript, URL externa, shell, AI, WhatsApp real ou ações implícitas por instalação de modelo.
