# WhatsApp Cloud — número oficial de teste

Esta integração permanece desabilitada enquanto `WHATSAPP_CLOUD_ENABLED` não for exatamente `true`. Nenhum token deve usar o prefixo `NEXT_PUBLIC_`.

1. Crie o app Business na Meta e habilite WhatsApp; use o número de teste fornecido.
2. Configure no painel da Meta o callback HTTPS `/api/webhooks/whatsapp`, o mesmo `WHATSAPP_WEBHOOK_VERIFY_TOKEN` e os campos de mensagens/status. A API Graph atual indicada pela documentação oficial é `v27.0`.
3. Armazene `WHATSAPP_APP_SECRET`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` e um `WHATSAPP_INGRESS_TOKEN` aleatório apenas no servidor. Grave somente o SHA-256 deste último em `connect_integrations.config.ingress_token_hash`, junto de `phone_number_id`.
4. Após aplicar a migration incremental revisada, um gestor solicita um código pelo Connect e o envia para o número de teste. O webhook compara apenas hashes, limita tentativas e marca o vínculo como uso único.

O receptor valida `X-Hub-Signature-256` sobre o corpo original e só retorna 200 após a RPC persistir o evento. Áudio é registrado como mídia pendente; não há download, transcrição ou envio de mensagens reais nesta fase. Consulte a documentação oficial da [Meta para webhooks](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/) e da [WhatsApp Business Platform](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview) antes da configuração.
