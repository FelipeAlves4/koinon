# Contrato Forms e QR Codes para entrada em Care

Status: **implementado na Launch Sprint 02, desligado por padrão** · 2026-12-08. Contrato efetivo, desvios (endereço em texto, sem expiração) e rollout: `docs/design/launch-sprint-02-forms-qr.md`. O texto abaixo é a preparação original.

## Fluxo pretendido

```mermaid
sequenceDiagram
  participant Visitante
  participant Public as Endpoint público limitado
  participant DB as PostgreSQL/RPC controlada
  participant Care as Jornada publicada
  Visitante->>Public: envia formulário identificado por token aleatório
  Public->>Public: rate limit, validação de origem, campos allowlist e idempotência
  Public->>DB: submete somente ao contrato RPC de entrada pública
  DB->>DB: valida token, tenant, campos, duplicidade e consentimento
  DB->>Care: cria/identifica pessoa segundo política aprovada e insere se permitido
  DB-->>Visitante: confirmação neutra, sem revelar existência de cadastro
```

## Controles de bloqueio antes de publicar

- Token público criptograficamente aleatório, não sequencial, com rotação, expiração e revogação; lookup por hash. Nunca expor UUID operacional.
- Definição do formulário vinculada à organização e a versão publicada da jornada; campos aprovados e limites de tamanho/quantidade; sem campo para papel, tenant, assignee ou estado interno.
- Rate limit por token/IP com limites que evitem enumerar pessoas; proteção de spam acessível, revisão de retenção de IP e sem depender exclusivamente de CAPTCHA.
- Chave idempotente de submissão criada pelo cliente e vinculada ao token; deduplicação segura em concorrência. Re-submissão devolve confirmação neutra.
- Matching/deduplicação por contato exige política explícita, revisão de ambiguidade e minimização. Não fundir registros automaticamente por nome; não revelar ao visitante se email/telefone já existe.
- Consentimento separado por finalidade/canal, texto e versão apresentados, timestamp e proveniência; a entrada na jornada não equivale a consentimento para contato.
- Audit trail sem formulário completo, PII ou nota pastoral. Comunicação não dispara na instalação/submissão; eventual ação tem gate de aprovação e consentimento revalidado.
- RLS segue bloqueando anon nas tabelas operacionais. O endpoint chama uma função estreita que valida token e allowlist, não concede escrita anônima direta nem usa service role ampla.
- QR só codifica a URL do token; não contém ID, nome ou status de membro. Permite revogação e troca sem migrar pessoas.

## Critérios de liberação futura

Teste descartável com duas organizações, token expirado/revogado, enumerabilidade, replay concorrente, payload excessivo, abuso de rate limit, consentimento ausente/revogado, duplicata e falha entre pessoa e matrícula. Revisar LGPD, retenção e texto com responsável antes de abrir a rota pública.
