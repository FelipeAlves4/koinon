# Número de teste oficial da Meta

Mantenha `WHATSAPP_CLOUD_ENABLED` ausente ou com valor diferente de `true` até que a migration de memória tenha sido revisada e aplicada. Depois, crie um aplicativo Meta, adicione o número de teste, configure `WHATSAPP_WEBHOOK_VERIFY_TOKEN` e `WHATSAPP_APP_SECRET` como segredos de servidor e aponte o callback para `/api/webhooks/whatsapp`.

O receptor deve validar a assinatura, persistir o evento externo idempotentemente e somente então responder. Ele nunca deve criar sessão Supabase, usar `service_role` no cliente nem enviar respostas reais antes de existir um provedor de mensagens aprovado. Áudios devem respeitar os limites do contrato `TranscriptionProvider` (tipo MIME permitido, duração e tamanho) antes de qualquer download ou transcrição.
