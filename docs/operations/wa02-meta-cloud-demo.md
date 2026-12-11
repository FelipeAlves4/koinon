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

## Evidência do envio real pela API oficial (sem a Central)

Antes da Central, o envio real foi validado pela ferramenta mínima `backend/tools/cloud_send_once.py --text` (WA 01), com número de teste da Meta:

- Número validado: **Test Number**, qualidade **GREEN**.
- Resultado: **accepted**, com id de mensagem terminado em `…RENCNwA=`.
- A mensagem personalizada **chegou ao celular** do operador.

Isso comprova token, WABA, número, destinatário de teste e a rota até a Meta. O que falta provar é o mesmo envio **feito pela Central do Salmo23** (procedimento abaixo). Token e telefone não são registrados aqui nem no histórico do Git.

## Ambiente `wa-meta` (implementado)

Perfil opcional, separado do WA-LAB (Evolution) e da homologação convencional (que continua em Mock). Os dois perfis nunca ficam ligados juntos.

- `deploy/homologation/compose.wa-meta.yaml`, aplicado só por `wa-meta.sh` e pelo CI (`HML_WA_META=1`); `up.sh`, `down.sh` e o preflight o recusam se herdado do ambiente.
- **Entrada** (`meta-in`, Caddy): publica só `127.0.0.1:<HML_META_PORT>`; aceita **GET/POST** em `/api/v1/communication/whatsapp/cloud/webhook`, corpo ≤ 1 MB, o resto responde 404, sem registro de acesso. O túnel do operador aponta só para essa porta.
- **Saída** (`meta-out`, nginx stream): repasse TLS por SNI **somente para `graph.facebook.com:443`**; qualquer outro nome vai para um destino que recusa. A saída resolve o destino por DNS público fixo (1.1.1.1/9.9.9.9), porque o DNS do Docker devolveria o próprio alias. A `api` fica na rede interna `meta-api` (sem rota para a internet) e resolve `graph.facebook.com` para `meta-out`; o certificado validado é o real da Meta.
- `api` em `KOINON_WHATSAPP_CONNECTIONS_PROVIDER=cloud` com `KOINON_WHATSAPP_CLOUD_ENABLED=true`; segredos em `wa-meta.env` (modo 600, só chaves `HML_META_*`): chave de credenciais (32 bytes base64), App Secret e token de verificação. O **token da Meta não passa por esse arquivo**: é digitado em `flask whatsapp connect` e guardado cifrado no banco.
- `policy-check.py --wa-meta` (+ `--meta-caddy`, `--meta-egress`) e 95 mutações no `policy-selftest.py`; a política padrão reprova o overlay.
- Comandos: `wa-meta.sh status | check | on | probe | off`. `probe` prova: api sem internet direta, saída só para a Meta, entrada só no webhook (desafio, assinatura inválida/ausente/válida, outros caminhos 404). `off` recria a api em Mock e remove entrada, saída e redes `meta-*`.
- CI (etapa `wa-meta`): sem WhatsApp e sem mensagem; faz **uma** verificação de número com token **falso**, recusada pela Meta, só para provar o caminho `api → meta-out → graph.facebook.com`.

## Procedimento da primeira demonstração real pela Central

Não executar nada na VPS ou produção a partir do Claude: os comandos abaixo são do operador, numa instância de homologação própria (ou na máquina local), com **número de teste da Meta** e **destinatário cadastrado como número de teste** na própria conta de desenvolvimento. Sem envio em massa; um provedor ativo, sem fallback.

Pré-requisitos: app de desenvolvimento na Meta; token temporário ou de usuário do sistema (não vai em argumento nem em arquivo); WABA id e phone number id; modelo aprovado (`hello_world`/en_US serve; um `pt_BR` próprio é melhor); homologação convencional no ar em Mock.

1. **Configurar o ambiente** (uma vez): copie `deploy/homologation/env/wa-meta.env.example` para `<config>/wa-meta.env`, `chmod 600`, e preencha `HML_META_CREDENTIAL_KEY` (`openssl rand -base64 32`), `HML_META_APP_SECRET` (App Secret do app na Meta) e `HML_META_VERIFY_TOKEN` (texto aleatório de 16+ caracteres, diferente do App Secret). Não cole esses valores em chat.
2. `bash deploy/homologation/wa-meta.sh check` → deve terminar sem erro (nada é alterado).
3. `bash deploy/homologation/wa-meta.sh on` e depois `bash deploy/homologation/wa-meta.sh probe` → todos PASS. O provedor ativo passa a ser `cloud`.
4. **Cadastrar o número** (o token é pedido no terminal, escondido): `bash deploy/homologation/wa-meta.sh operator connect --organization <uuid> --waba <waba_id> --phone-number-id <id>`. O subcomando cria uma credencial de banco **efêmera** (papel `koinon_wa_operator`: só executa as funções `operator_*`, sem superusuário nem bypass de RLS), sem guardar senha, e a revoga ao final. Não é preciso definir `KOINON_WHATSAPP_OPERATOR_DATABASE_URL` à mão.
5. **Cadastrar o modelo** como a Meta aprovou: `bash deploy/homologation/wa-meta.sh operator template --organization <uuid> --name hello_world --language en_US --category utility --purpose comunicados --body "Hello World" --status approved`.
6. **Expor só o webhook**: túnel temporário do operador para `127.0.0.1:<HML_META_PORT>`; no painel da Meta, em WhatsApp → Configuração, URL `https://<túnel>/api/v1/communication/whatsapp/cloud/webhook`, token de verificação = `HML_META_VERIFY_TOKEN`, assinar o campo `messages`. A Meta chama o GET de desafio e deve aceitar.
7. **Central → Conexões → Criar conexão.** Deve ficar “Conectado” e mostrar “WhatsApp oficial (Meta Cloud API)”. “Falha” = confira token, WABA e id.
8. **Pessoa de teste** (sintética) com telefone = o **destinatário autorizado**, ou seja, o seu celular cadastrado na lista de destinatários de teste da Meta. **Não** use o número remetente ("Test Number") fornecido pela Meta: ele é o remetente, não o destinatário. A pessoa precisa ter consentimento de “comunicados” registrado (dado sintético; o telefone fica só no banco, nunca em docs ou logs).
9. **Mensagens → Modelo aprovado → Revisar → Confirmar.** O histórico mostra “Aceita” e, pelos recibos reais, “Enviada”, “Entregue”, “Lida”. Confirme que chegou ao celular.
10. **Janela de 24 h:** antes de responder, “Texto livre” deve recusar (“Esta pessoa não escreveu nas últimas 24 horas”). Responda do celular ao número da Meta; a Central registra o evento (sem guardar o texto) e “Texto livre” passa a funcionar por 24 h.
11. **Descadastro:** responda `PARAR`; um novo envio para a pessoa deve ser recusado.
12. **Evidência a guardar** (sem token, telefone ou QR): capturas do histórico e do GET de verificação e a saída do `probe`.

Se algo falhar: `bash deploy/homologation/wa-meta.sh operator pause-all` interrompe de imediato; `bash deploy/homologation/wa-meta.sh off` devolve a homologação ao Mock.

## Validação real de 11/12/2026 e correções (sem dados pessoais)

Evidência sanitizada (homologação no commit `3601120`, produção intacta, probe WA-META com 31 PASS):

- 11:04 modelo `hello_world` enviado pela Central, recebido e lido; 11:06 resposta do celular recebida pelo webhook real; 11:07 texto personalizado enviado pela Central, recebido e lido.
- Banco: provedor `cloud`, identificadores externos presentes, estados `delivered`/`read`.

Correções feitas a partir dela:

1. **Rótulo “Recebida (simulada)”** aparecia em mensagens reais. Agora só canais simulados mostram “simulada”; reais mostram “Recebida”.
2. **Falso sucesso na rejeição.** O servidor registra o envio e responde 2xx mesmo quando a Meta recusa; a tela tratava todo 2xx como sucesso. Agora a resposta traz o estado e o motivo e a tela mostra erro (“Não enviada: … Nada foi entregue.”) quando o estado é `failed`, aviso quando é incerto e sucesso só para aceita/enviada/entregue/lida. Erro **131030** (“destinatário fora da lista de autorizados”) tem texto próprio. Uma recusa encerra a intenção: o próximo envio usa chave nova; um resultado incerto mantém a chave (não duplica).
3. **Desconectar canal de outro provedor.** Um vínculo deixado por outro provedor (ex.: Mock com Cloud ativo) não podia ser desconectado e bloqueava a nova conexão. Agora a desconexão desse vínculo é **só local**: nenhum provedor é chamado, nada é enviado, e continuam valendo a organização dona e o papel de gestor. Pareamento, status e envio continuam recusados para canais de outro provedor.
4. **Credencial administrativa do operador.** `wa-meta.sh operator <connect|template|pause-all|resume-all>` (passo 4): papel `koinon_wa_operator` sem login por padrão, senha aleatória nova por comando (stdin do psql e variável de ambiente do exec; nunca em argumento, arquivo ou tela) e `nologin` de volta ao fim ou em falha. O CI prova o ciclo, a revogação e que a saída não imprime DSN.
5. **Nono dígito.** Investigado sem presumir máscara: o formulário não tem máscara que corte dígitos; `normalizePhone` (TS) e `connect_normalize_phone` (SQL) guardam exatamente o que foi digitado, inclusive DDD 55 e números de 8 dígitos (testes de regressão em `src/lib/phone.test.ts`). O banco **não** acrescenta nem remove o 9 ao salvar; só a chave de casamento de mensagens **recebidas** (`koinon_whatsapp.phone_key`) o ignora. Hipótese a confirmar, não afirmada: a lista de destinatários da Meta e o `wa_id` de números brasileiros antigos podem estar registrados **sem** o 9, e o erro 131030 aparece quando o número enviado difere do cadastrado. Para checar sem expor números: na homologação, `select length(regexp_replace(phone,'[^0-9]','','g')) as digitos, count(*) from public.people where phone is not null group by 1` (13 = com o 9; 12 = sem) e compare com o formato exibido na lista de destinatários do painel da Meta. Se divergir, corrija o **cadastro da pessoa** (ou o da lista na Meta), nunca por tentativa e erro no envio.

## Reversão

0. Ambiente `wa-meta`: `bash deploy/homologation/wa-meta.sh off` (api em Mock, remove entrada, saída e redes).
1. Interromper o envio imediatamente: `bash deploy/homologation/wa-meta.sh operator pause-all` (efeito imediato no canal Cloud) ou desconectar o canal na Central.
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
