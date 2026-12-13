# ADR 0016 — Resolução de provedor WhatsApp por organização e canal

Status: **aceita e implementada na branch `feature/evolution-commercial-integration`** · 2026-12-13

## Contexto

A Central usa `ChannelService`, `WhatsAppProvider`, `ChannelStore`/`PostgresChannelStore`, a política de destinatários e o BFF Next. `public.whatsapp_channels` já persiste organização, provedor, identificador externo e estado; as mensagens/eventos usam FK composta `(channel_id, organization_id)`. RLS permite leitura apenas a gestores da organização e não concede escrita ao navegador. Cloud guarda tokens criptografados em `koinon_whatsapp.credentials`; não há credenciais Evolution na tabela de canais.

A implementação anterior escolhia um único provedor por `KOINON_WHATSAPP_CONNECTIONS_PROVIDER`, impedindo organizações distintas e fazendo a recepção Meta depender dessa escolha global. A Meta também tem integração própria de outbox/campanhas e contrato por número/WABA, enquanto Evolution usa instância.

## Decisão

- A seleção comercial ocorre explicitamente ao criar um canal (`provider` em `mock|cloud|evolution`). O servidor gera identificadores Evolution/Mock; a Cloud resolve o número configurado para aquela organização. O cliente não escolhe identificador externo, credencial, URL ou instância.
- Em cada operação subsequente, primeiro se valida o TenantContext e se busca o canal por `(id, organization_id)`; em seguida `ChannelProviderResolver` resolve exatamente o provedor persistido. Discrepância, integração desligada ou configuração inválida falha fechada. Não existe fallback entre Cloud, Evolution e Mock.
- Webhooks têm rotas e autenticação distintas: assinatura oficial Meta e segredo Evolution. Ambos normalizam eventos para o canal armazenado; o payload não escolhe organização. Meta permanece disponível mesmo que outra organização use Evolution.
- `KOINON_EVOLUTION_ENABLED` e `KOINON_EVOLUTION_COMMERCIAL_ENABLED` precisam estar ativos para Evolution comercial em staging/produção; defaults permanecem desligados. O antigo seletor global não direciona a Central.
- Não se cria migration: as constraints, RLS e funções existentes provam propriedade e escopo. Mudança futura de schema requer nova auditoria e migration aditiva. Consultas do frontend não recebem tokens ou segredos.
- Campanhas/outbox ficam inalterados nesta fase. A integração futura deve levar o `channel_id` reservado no outbox, validar sua organização, resolver o canal persistido e encaminhar por um adapter ao mesmo ledger idempotente; não deve inferir provedor de variável global nem reenviar automaticamente resultado incerto. O worker Cloud atual continua Cloud-only até essa fase ser construída e revisada.

## Contratos existentes mapeados

| Camada | Contrato |
|---|---|
| Domínio | `WhatsAppProvider`, `ConnectionInfo`, eventos/recibos normalizados e capabilities |
| Aplicação | `ChannelService` autoriza gestor, canal, consentimento/oposição, envio idempotente e eventos |
| Persistência | `ChannelStore`; `public.whatsapp_channels`; `koinon_whatsapp.channel_*`; mensagens sem corpo |
| Adaptadores | `EvolutionProvider`, `CloudChannelProvider`, `MockWhatsAppProvider` e Mock persistente |
| API | Blueprint Flask `/api/v1/communication/organizations/{org}/channels`; BFF same-origin com allowlist |
| Cloud campanhas | `whatsapp_connections`, credenciais criptografadas, templates e outbox/worker separados |

## Consequências e limites

Uma organização pode manter um canal por provedor conforme a restrição de canal ativo existente; operações são vinculadas ao canal, não a uma configuração global. O webhook Evolution continua protegido por segredo compartilhado e depende de rede privada/proxy confiável; a API administrativa não deve ser publicada. A Evolution usa WhatsApp Web/Baileys, não a API oficial Meta: há risco de bloqueio, mudança de protocolo e condições comerciais/termos do WhatsApp. Usar apenas mensagens autorizadas, respeitar opt-out, limites e pausas; não contornar controles ou bloqueios. A licença de código da Evolution e suas dependências não substitui autorização para uso do WhatsApp; revisão jurídica/operacional precede habilitação comercial.

Fase 01 não fazia pareamento real/QR em rede comercial nem envio Evolution.

## Adendo Fase 02 — conexão individual real

- QR, conexão, status, desconexão e envio são operações do provider persistido no canal da organização. O identificador externo é sempre gerado no servidor; API key, sessão e QR não são persistidos nem retornados fora do fluxo transitório.
- A UI atualiza status com polling limitado e cancelável; a identificação conectada é extraída da instância Evolution selecionada e só o número normalizado é exibido ao gestor. O QR tem lease local de 60 segundos para renovar a apresentação; o provedor pode invalidá-lo antes.
- O envio individual passa pelo `ChannelService`, política existente de consentimento/descadastro, fingerprint e ledger de idempotência. `sending_paused` é checado atomicamente com a reserva no PostgreSQL. Resultado incerto permanece `delivery_unknown`, sem reenvio automático. Não há fallback para Meta ou Mock.
- Evolution e Cloud recebem webhooks por rotas separadas e provider explícito; o tenant é obtido pelo vínculo persistido de `external_instance_id` + provider, nunca do payload. Deduplicação/ordenação permanecem no ledger existente.
- A Fase 02 não migra campanhas para o provider Evolution nem cria outro outbox. O envio Cloud legado e seu worker permanecem intactos. Uma futura integração com outbox deve adaptar o dispatch para `channel_id`/provider e reaproveitar reserva, idempotência, pausa, consentimento e reconciliação do ledger, com deduplicação em ambos os sistemas; evitar uma fila paralela.
- `KOINON_EVOLUTION_ENABLED`, `KOINON_EVOLUTION_COMMERCIAL_ENABLED`, `KOINON_WHATSAPP_CONNECTIONS_ENABLED` e a flag de UI só entram no perfil opt-in WA-LAB. Mock e simulação ficam desligados nesse runtime. Política comercial do Connect AI não muda.

Limites restantes: QR e envio real não foram validados contra um número real; isso cabe ao operador em homologação controlada. O timeout da criação mantém o canal `degraded` para bloquear criação duplicada. Licença/termos e riscos do provider não oficial continuam pré-condição para ativação comercial.
