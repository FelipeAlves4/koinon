# WA 02 · Meta Cloud API na Central de Comunicação

Estado: implementado e testado com provedores simulados. **Nenhum envio real foi feito por agentes** e nada foi alterado na VPS, na produção ou no Supabase remoto.

## O que existe

A Central tem três provedores independentes, escolhidos por configuração do ambiente, **sem fallback automático**:

| Provedor | `KOINON_WHATSAPP_CONNECTIONS_PROVIDER` | Observação |
| --- | --- | --- |
| Mock | `mock` | só `development`/`test`; é o da homologação convencional |
| Meta Cloud API (oficial) | `cloud` | exige `KOINON_WHATSAPP_CLOUD_ENABLED=true` (padrão `false`) |
| Evolution (não oficial) | `evolution` | pareamento do 2.3.8 continua bloqueado; não alterado |

Reaproveitado da Sprint 03: `CloudWhatsAppProvider` (só `graph.facebook.com`, sem redirecionamento), `CredentialCipher` (AES-256-GCM presa à igreja e ao número), `whatsapp_connections`, `koinon_whatsapp.credentials`, `whatsapp_templates`, `koinon_whatsapp.contacts` (janela de 24 h e descadastro) e a regra única de elegibilidade `ineligibility(...)`.

Novo:

- `backend/app/infrastructure/whatsapp_providers/cloud.py`: adaptador do contrato da Central. O id externo do canal é o `phone_number_id` **configurado pelo operador para aquela igreja** (ninguém digita identificador de provedor). O token é decifrado só no backend, por chamada.
- Migration aditiva `20261219120000_whatsapp_cloud_channel.sql`: funções do gateway `channel_cloud_connection`, `channel_cloud_credential`, `channel_recipient(…, kind)`, `channel_templates_list`, `channel_template_render`, `channel_cloud_inbound`. Nenhuma tabela nova; nenhuma migration existente renumerada.
- `ChannelService.send_template` e `send_text` com regra da janela (`outside_window` quando a pessoa não escreveu nas últimas 24 h); idempotência por impressão digital com operação `send_template`.
- Rotas (todas só gestor, igreja vinda do caminho autorizado): `GET …/channels/templates`, `POST …/channels/{id}/template-messages`; Meta: `GET` e `POST /api/v1/communication/whatsapp/cloud/webhook`.
- Interface: o aviso “API oficial da Meta”, seletor “Modelo aprovado / Texto livre (janela de 24 h)”, pré-visualização do modelo com lacunas `[1]`, `[2]`, confirmação antes do envio, estados reais do histórico (“Aceita” ≠ “Entregue”), erros compreensíveis.

## Segurança (resumo do que os testes cobrem)

- Webhook: `GET` valida `hub.verify_token` em tempo constante; `POST` valida `X-Hub-Signature-256` sobre o **corpo original** com o app secret; ≤ 1 MB; respostas uniformes. A igreja vem do canal armazenado para o `phone_number_id` recebido: o conteúdo nunca nomeia a igreja. Os endpoints só existem (senão 404) enquanto o provedor ativo é `cloud`.
- Deduplicação por `provider + dedup_key`; recibo atrasado nunca rebaixa `lida`; falha tardia nunca sobrescreve `lida/entregue`.
- Mensagem recebida: guarda só id e horário; o texto serve apenas para reconhecer palavra de descadastro (`parar`, `sair`…) e não é armazenado.
- Token: cifrado em repouso, decifrado em memória no backend, nunca vai ao navegador nem a logs. Funções do gateway negadas a `anon/authenticated`.
- Pausa: `flask whatsapp pause-all` e a pausa por número bloqueiam o canal Cloud (a função de credencial retorna nulo).
- Classificação: `accepted` → Aceita; Meta recusou/limite → Falhou; token/conta (blocking) → Falhou com aviso ao operador; resposta incerta/timeout → **Entrega incerta**, nunca reenviada sozinha.

## Procedimento da primeira demonstração real

Pré-requisitos (fora do Claude): app de desenvolvimento na Meta com número de teste, token temporário ou de usuário do sistema, destinatário **cadastrado como número de teste** da própria conta de desenvolvimento, e modelo aprovado (`hello_world`/en_US serve; um modelo próprio `pt_BR` é melhor).

1. **Ambiente isolado.** Não use a homologação convencional (continua em Mock). Use uma instância separada (ver “Ambiente `wa-meta`”).
2. **Variáveis** (sem commitar valores): `KOINON_WHATSAPP_CONNECTIONS_ENABLED=true`, `KOINON_WHATSAPP_CONNECTIONS_PROVIDER=cloud`, `KOINON_WHATSAPP_CLOUD_ENABLED=true`, `KOINON_WHATSAPP_CREDENTIAL_KEY` (32 bytes em base64), `WHATSAPP_APP_SECRET`, `WHATSAPP_WEBHOOK_VERIFY_TOKEN`, `KOINON_WHATSAPP_DATABASE_URL`, `KOINON_WHATSAPP_CENTER_UI_ENABLED=true`. `KOINON_WHATSAPP_MOCK_ENABLED=false`.
3. **Cadastrar o número** (token digitado, nunca como argumento): `flask whatsapp connect --organization <uuid> --waba <waba_id> --phone-number-id <id>`.
4. **Cadastrar o modelo** como a Meta aprovou: `flask whatsapp template --organization <uuid> --name hello_world --language en_US --category utility --purpose comunicados --body "Hello World" --status approved`.
5. **Assinar o webhook** no painel da Meta: URL pública `https://<host>/api/v1/communication/whatsapp/cloud/webhook`, token de verificação igual a `WHATSAPP_WEBHOOK_VERIFY_TOKEN`, campo `messages`. A Meta chama o `GET` de desafio; deve retornar 200.
6. **Central → Conexões → Criar conexão.** Deve ficar “Conectado” (a Meta confirmou que o número pertence à conta). Se ficar “Falha”, confira token, WABA e id do número.
7. **Pessoa de teste** com telefone = o número de teste da Meta, consentimento de “comunicados” registrado e dado sintético.
8. **Mensagens → Modelo aprovado → Revisar → Confirmar.** O histórico mostra “Aceita”; os recibos reais da Meta movem para “Enviada”, “Entregue”, “Lida”.
9. **Janela de 24 h:** responda do celular de teste ao número da Meta; a mensagem recebida abre a janela e “Texto livre” passa a funcionar para essa pessoa durante 24 h. Antes disso, texto livre devolve “Esta pessoa não escreveu nas últimas 24 horas”.
10. **Descadastro:** responda `PARAR`; novos envios para a pessoa são recusados.

Evidência a guardar (sem tokens, QR ou telefones): capturas do histórico e do `GET` de verificação, contagens de estados.

## Ambiente `wa-meta` (desenho; não implementado)

Separado do WA-LAB (Evolution) e da homologação convencional, perfil opcional como o `wa-lab.sh`:

- `compose.wa-meta.yaml` aplicado só por script próprio (`HML_WA_META=1`), recusado se herdado do ambiente, igual ao WA-LAB.
- Saída da `api`: somente HTTPS para `graph.facebook.com`, por um proxy de saída com allowlist (CONNECT só para esse host:443); sem outras saídas.
- Entrada pública: **uma** rota, `GET/POST /api/v1/communication/whatsapp/cloud/webhook`, por um portão (Caddy) que nega todo o resto, limita corpo a 1 MB e método; túnel temporário (por exemplo, o do próprio Cloudflare/ngrok do operador) apontando só para esse portão, nunca para a web ou o Supabase.
- `policy-check.py --wa-meta` com mutações próprias e etapa de CI com um Graph simulado, como no `wa-lab`.
- Só entra depois da primeira demonstração manual, se for preciso repeti-la com frequência.

## Reversão

1. Interromper o envio imediatamente: `flask whatsapp pause-all` (efeito imediato no canal Cloud) ou desconectar o canal na Central.
2. Voltar ao Mock: `KOINON_WHATSAPP_CONNECTIONS_PROVIDER=mock`, `KOINON_WHATSAPP_CLOUD_ENABLED=false`, reiniciar a `api`. Os canais `cloud` ficam sem uso (`provider_mismatch`), o histórico é mantido.
3. Meta: remover a assinatura do webhook e revogar o token no painel.
4. A migration é aditiva (funções novas); não há dado para desfazer. Se precisar removê-las, `drop function koinon_whatsapp.channel_cloud_*` e as sobrecargas novas, depois de voltar ao Mock.

## Limitações conhecidas

- Sem envio em massa, cobrança por mensagem, Embedded Signup nem onboarding comercial: o número é cadastrado pelo operador.
- Um canal ativo por igreja e provedor; a escolha do provedor ainda é do ambiente (a arquitetura permite seleção por igreja depois).
- Mensagens recebidas aparecem no histórico só como evento (sem texto); responder exige a janela aberta.
- Mídia, botões interativos e modelos com cabeçalho/botão não são tratados; só corpo com parâmetros de texto.
- O CI nunca envia de verdade: Graph simulado nos testes de backend; SQL em banco descartável.
- Termo de ciência de riscos da modalidade não oficial (Evolution) continua pendente e obrigatório antes da oferta comercial.
