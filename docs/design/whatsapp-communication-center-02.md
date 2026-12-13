# WhatsApp Communication Center · Product Evolution 02

Branch `launch/whatsapp-communication-center-02`, criada de `launch/whatsapp-foundation-01b` @ `d02cb22`. Tudo local e **simulado**: nenhum número real, nenhuma chamada à Evolution real, nenhuma migration remota, deploy ou merge. A Evolution continua sem homologação.

## O que foi entregue

Uma jornada vertical dentro de **Comunicação** (`/area/comunicacao` → "Abrir a Central" → `/area/comunicacao/central`): Visão geral, Conexões, Mensagens e Atividade, sobre o `ChannelService` da Fundação 01/01B e um **Mock persistente em PostgreSQL**.

| Camada | Arquivos principais |
|---|---|
| Banco | `supabase/migrations/20261215120000_whatsapp_communication_center.sql` |
| Domínio/aplicação | `backend/app/application/whatsapp_channels.py` (fingerprint, `IdempotencyConflict`, `simulate`, listagens) |
| Infra | `infrastructure/whatsapp_channels.py` (`PostgresChannelStore`, `PostgresRecipientPolicy`, `PostgresMockState`), `whatsapp_providers/mock_persistent.py` |
| API Flask | `presentation/whatsapp_channels.py` (blueprint, CLI `whatsapp-channels reconcile`), ligação em `create_app` (`_wire_channels`) |
| BFF Next | `src/app/api/v1/communication/organizations/[organizationId]/channels/[[...path]]/route.ts`, `src/lib/whatsapp-center-bff.ts` |
| UI | `src/components/communication-center/*`, `src/domain/whatsapp-center.ts`, `src/lib/whatsapp-center-client.ts`, `src/app/area/comunicacao/central/*` |
| Testes | SQL `supabase/tests/whatsapp_communication_center.sql`; pytest `test_whatsapp_channels_http.py`, `test_whatsapp_center_integration.py` (PostgreSQL); Vitest (BFF, cliente, domínio, shell); Playwright `tests/communication-center.spec.ts` |

## Decisões

1. **Mock persistente por banco, não por processo.** Tabela `koinon_whatsapp.mock_instances` (sem coluna de organização de propósito); toda função `mock_*` prova que o id pertence a um canal `provider='mock'` e `simulated`. Um canal real nunca é criado, alterado ou simulado por elas. O estado sobrevive a requisições, instâncias, workers e reinício. Ids de mensagem determinísticos `mock.<instância>.NNNNNN` por uma sequência atômica (só com a instância `connected`).
2. **Mock recusado em produção.** `build_provider` só aceita o mock com `KOINON_WHATSAPP_MOCK_ENABLED=true` **e** `KOINON_ENV` em `development`/`test`; fora disso responde 503 `module_unavailable`. `KOINON_WHATSAPP_SIMULATION_ENABLED` é ignorada fora de dev/test já na leitura da configuração, e a rota `/simulate` responde 404 sem a flag (backend), além de ficar fora da allowlist do BFF.
3. **Idempotência por fingerprint.** HMAC-SHA256 (segredo `KOINON_WHATSAPP_IDEMPOTENCY_SECRET`, ≥ 32 caracteres) sobre a versão, a operação, organização, canal, destinatário, finalidade e texto, com campos prefixados por tamanho (codificação sem ambiguidade). O banco compara na mesma transação da reserva (`channel_message_begin`): mesma chave + mesmo pedido devolve a operação existente; mesma chave + pedido diferente devolve `conflict` → HTTP **409** `idempotency_conflict`; 8 pedidos concorrentes executam uma vez (`insert … on conflict do nothing` e leitura do vencedor). Incerto (timeout) nunca é reenviado. O texto **não é armazenado**: só `body_length`, o fingerprint e `fingerprint_version`.
   - *Linhas legadas* (sem fingerprint, de antes da migration) não podem ser comparadas: devolvem a operação existente e nunca geram conflito.
   - *Versão:* `FINGERPRINT_VERSION = 1` gravada por mensagem; mudar o formato exige nova versão.
   - *Rotação:* `KOINON_WHATSAPP_IDEMPOTENCY_SECRET_PREVIOUS` entra como alternativa na comparação; o novo segredo passa a gravar. Sem segredo configurado o envio falha fechado (503).
4. **`RecipientPolicy` real** = a regra única que já existia (`koinon_whatsapp.ineligibility`), com `kind='canal'` (sem a janela de 24 h da Meta): pessoa na organização, não arquivada, telefone válido, sem descadastro (`koinon_whatsapp.contacts`), consentimento por finalidade em `communication_preferences`. Falta de informação bloqueia. O navegador envia só `personId`; o número sai do banco direto para o provedor e nunca volta em resposta. Lista de opções (`channel_recipient_options`) devolve só `id` e `name` de pessoas elegíveis.
5. **Reconciliação.** `channel_message_reconcile` agora usa `for update skip locked` em lote de até 500, reavalia o predicado após o lock e só altera `processing`/`pending` antigos → `delivery_unknown`, registrando `reconciled` na linha do tempo. Estados avançados (aceita, entregue, lida, falha) nunca são tocados; um recibo posterior ainda resolve `delivery_unknown`. **Agendador:** havia Celery beat (`celery_app.py`); foi adicionada a tarefa `koinon.whatsapp.channels.reconcile` (a cada 300 s, só quando `KOINON_WHATSAPP_CONNECTIONS_ENABLED` e DSN existem), que mexe apenas no banco, não chama provedor e não reenvia. Também existe `flask whatsapp-channels reconcile --window N` para execução manual. Nenhum worker de comunicação real foi habilitado.
6. **Linha do tempo própria** (`koinon_whatsapp.channel_activity`): eventos normalizados (criação, pareamento, mudança de estado, envio, aceite, entrega, leitura, falha, incerteza, recebimento, conferência). Sem payload do provedor, sem texto, `detail` ≤ 40 caracteres. O resumo (indicadores) é calculado só sobre `channel_messages` persistido.
7. **API sem vazamento.** Respostas mínimas e normalizadas; sem `externalInstanceId`, telefones, texto, payloads, chaves ou URLs. Paginação por cursor (`createdAt|id`), limite máximo 50, filtros validados. Canal inexistente e canal de outra organização respondem igualmente 404. `Cache-Control: no-store` em tudo; o QR é transitório (resposta de `POST /pairing`, nunca persistido nem logado).
8. **Evento simulado usa o mesmo caminho do webhook** (`normalize_event` → `channel_ingest_event`): dedup, ordem e persistência idênticas. O webhook público da Evolution **continua fora de escopo**.
9. **UI** reaproveita `AreaShell`, `Button`, `Dialog`, `Skeleton` e o vocabulário visual de Comunicação; a Central entra por um cartão em `/area/comunicacao` (somente com `KOINON_WHATSAPP_CENTER_UI_ENABLED=true`), sem mexer na sidebar global.

## Endpoints (Flask, prefixo `/api/v1/communication/organizations/{org}/channels`, papel `gestor`)

`GET /` · `POST /` (201) · `GET /{id}` · `POST /{id}/refresh` · `POST /{id}/pairing` · `POST /{id}/disconnect` · `GET /{id}/messages` · `POST /{id}/messages` (cabeçalho `Idempotency-Key`; 202 criado, 200 existente) · `GET /{id}/events?type=` · `GET /{id}/summary` · `GET /recipients?purpose=&q=` · `POST /{id}/simulate` (só dev/test com flag). Erros: 400, 401, 403, 404, 409 (`channel_exists`, `idempotency_conflict`, `provider_mismatch`, `channel_not_connected`, `not_awaiting_pairing`), 422 (`recipient_not_authorized`, entrada inválida), 429, 503 (`module_unavailable`, `dependency_unavailable`). Timeout do provedor no envio grava `delivery_unknown` (nunca repete). O BFF repassa só esses status; qualquer outro vira 503 genérico.

## Políticas de segurança

- Autorização em toda operação: sessão validada → `require_tenant` (membro ativo, organização ativa, papel `gestor`) → organização vinda do caminho autorizado, nunca do corpo → canal buscado por `(id, organização)`.
- Funções `security definer` com `search_path = ''`, `revoke … from public, anon, authenticated`, `grant` somente ao `koinon_whatsapp_gateway`; tabelas novas com RLS ligada e sem grants (o gateway não lê `mock_instances` nem `channel_activity`; `mock_assert` e `activity_add` não são chamáveis por ele).
- BFF: allowlist de caminhos/métodos, `Origin` same-origin em escritas (CSRF), `Idempotency-Key` validada, query com lista permitida, corpo ≤ 16 KB, token só no servidor, `no-store`, e nunca chama a Evolution.
- LGPD: nenhum texto de mensagem armazenado; sem importação de contatos nem histórico real; telefones nunca saem em respostas, logs ou listagens.

## Configuração local para usar o Mock

Backend (`.env` local, nunca versionado): `KOINON_ENV=development`, `KOINON_WHATSAPP_CONNECTIONS_ENABLED=true`, `KOINON_WHATSAPP_CONNECTIONS_PROVIDER=mock`, `KOINON_WHATSAPP_MOCK_ENABLED=true`, `KOINON_WHATSAPP_SIMULATION_ENABLED=true`, `KOINON_WHATSAPP_IDEMPOTENCY_SECRET=<32+ caracteres aleatórios>`, `KOINON_WHATSAPP_DATABASE_URL=<login de menor privilégio membro de koinon_whatsapp_gateway>`. Web: `KOINON_WHATSAPP_CENTER_UI_ENABLED=true`, `KOINON_WHATSAPP_SIMULATION_ENABLED=true`, `BACKEND_API_BASE_URL`. A migration precisa estar aplicada no banco **local** (`supabase db reset`). Acesso: entrar como gestor → Comunicação → "Abrir a Central". Para ter destinatários: pessoa com telefone válido e consentimento `whatsapp`/`comunicados`.

## Limitações e riscos remanescentes

- Nenhuma validação visual foi feita nesta sessão (sem Docker/Supabase local); as capturas só existem se o CI as gerar (`whatsapp-center-*.png` no artefato). Não há afirmação de revisão visual manual.
- Testes de interação de componente (polling, cancelamento ao fechar) não rodam em Vitest (sem jsdom no projeto); ficam cobertos apenas pelo E2E do Playwright quando o CI o executa. Cobertura Vitest: BFF, cliente, domínio, intenção de envio e marcação estática.
- Evolution real segue **não homologada**; webhook público, campanhas, filas reais, inbox completo e créditos continuam fora de escopo. O segredo de idempotência e a sua rotação são operacionais (documentados acima), sem cofre integrado.
- O painel de simulação aparece quando a flag web está ligada e o canal é simulado; a proteção real é o backend (404 sem a flag e fora de dev/test).
- Reconciliação por beat compartilha o DSN do gateway: confirmar no deploy que o worker tem a mesma variável (nada foi aplicado fora do ambiente local/CI).

## Evolution multi-tenant foundation (2026-12-13)

Implemented on `feature/evolution-commercial-integration`: provider selection is explicit at
channel creation (`mock`, `cloud`, `evolution`), then all channel operations resolve the
persisted provider after tenant-scoped lookup. Cloud webhooks no longer depend on a global
provider selector; Meta's signed webhook and its outbox/campaign worker remain intact. The
BFF allowlists provider listing and validates creation input. Evolution is gated by both
`KOINON_EVOLUTION_ENABLED` and (in staging/production) `KOINON_EVOLUTION_COMMERCIAL_ENABLED`,
which defaults off. The legacy `KOINON_WHATSAPP_CONNECTIONS_PROVIDER` remains only for legacy
configuration compatibility and does not route Central operations.

No migration was added after audit: the channel's organization/provider binding, composite
foreign keys, RLS, and server-only write functions already establish ownership. The ledger
keeps message bodies and provider secrets out of frontend-visible queries. This phase does not
send real Evolution messages or connect the campaigns/outbox; see [ADR 0016](../architecture/adr/0016-whatsapp-tenant-provider-resolution.md)
and the private-network [Evolution reference](../../deploy/evolution/README.md).

Commercial license review: the pinned v2.3.8 source uses Apache 2.0 with extra conditions,
including an administrator-visible notice when used in a project; frontend console branding
must be retained if those frontend components are used. Confirm obligations against the exact
tag and its dependencies before commercial enablement. The official repository also identifies
v2.4.0 as introducing runtime license activation, so upgrades require a new license/behavior
review. Sources: [v2.3.8 release](https://github.com/evolution-foundation/evolution-api/releases/tag/2.3.8),
[license](https://github.com/evolution-foundation/evolution-api/blob/main/LICENSE).

## Fase 02 — conexão e envio individual controlados

A Central agora pode parear instância Evolution por canal: exibe QR transitório com renovação,
faz polling limitado/cancelável, mostra número conectado e permite reconexão/desconexão. A tela
avisa que Evolution é provider não oficial. Criação mantém estado reservado em falha incerta;
timeouts não são repetidos automaticamente. A pausa operacional é persistida por organização
e validada atomicamente na reserva de mensagem.

Envios individuais usam o `ChannelService`, política atual de consentimento/opt-out, idempotência
e ledger já existentes. Evolution e Cloud recebem webhooks em rotas/provider explícitos e
normalizam eventos para o mesmo ledger. Meta oficial e seu pipeline/outbox permanecem intactos;
campanhas Evolution e outbox multi-provider não fazem parte desta fase. Qualquer integração
futura deve adaptar o dispatch do outbox ao canal salvo, sem criar fila paralela.

O canal grava apenas o número normalizado do owner e flag de pausa; credenciais e QR não são
persistidos. A migration `20261222120000_whatsapp_evolution_connection.sql` é aditiva e deve
ser aplicada somente em ambiente controlado, nunca remotamente por este trabalho. Homologação
real permanece opt-in; perfil WA-LAB desliga Mock e simulação. O runbook [`WA02`](../operations/wa02-evolution-real-homologation.md)
prepara comandos manuais, recursos/backup/rollback e limitações. Testes usam fixtures sintéticas;
pareamento, envio e receipts com telefone real permanecem pendentes do operador.
