# WhatsApp Cloud — número oficial de teste

Este guia cobre o canal do assistente do gestor. Para a central de disparos, use `docs/design/launch-sprint-03-whatsapp.md`.

Esta integração permanece desabilitada enquanto `WHATSAPP_CLOUD_ENABLED` não for exatamente `true`. Nenhum token deve usar o prefixo `NEXT_PUBLIC_`.

1. Crie o app Business na Meta e habilite WhatsApp; use o número de teste fornecido.
2. Configure no painel da Meta o callback HTTPS `/api/webhooks/whatsapp`, o mesmo `WHATSAPP_WEBHOOK_VERIFY_TOKEN` e os campos de mensagens/status. Antes de ativar, consulte a versão suportada no painel e na documentação oficial da Meta; não copie uma versão Graph API antiga desta base de código.
3. Armazene apenas no servidor `WHATSAPP_APP_SECRET`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_INGRESS_TOKEN`, `WHATSAPP_PHONE_HASH_SECRET`, `WHATSAPP_LINK_CODE_SECRET`, `WHATSAPP_RECIPIENT_ENCRYPTION_KEY` (32 bytes em base64) e `WHATSAPP_WORKER_TOKEN`. Grave somente o SHA-256 do token de ingresso em `connect_integrations.config.ingress_token_hash`, junto de `phone_number_id`.
4. Após aplicar a migration incremental revisada, um gestor solicita um código pelo Connect e o envia para o número de teste. O webhook compara apenas hashes, limita tentativas e marca o vínculo como uso único.

O receptor valida `X-Hub-Signature-256` sobre o corpo original e só retorna 200 após a RPC persistir o evento. Processe filas sem tráfego novo por `POST /api/internal/whatsapp-worker`, usando `Authorization: Bearer $WHATSAPP_WORKER_TOKEN`. Mantenha `WHATSAPP_OUTBOUND_ENABLED=false`; quando autorizado numa fase futura, o worker cifra/decifra o destinatário apenas no servidor, usa o endpoint oficial `/{PHONE_NUMBER_ID}/messages`, registra o ID retornado e não reenvia resultados incertos. Consulte a documentação oficial da [Meta para webhooks](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/) e de [mensagens Cloud API](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/send-messages) antes da configuração.
