# Launch Sprint 03: WhatsApp Commercial MVP

2026-12-08 · branch `launch/whatsapp-commercial-mvp` · base `8ba34bf`

Nada remoto foi alterado, nenhuma mensagem real foi enviada e a integração fica desligada por padrão.

## Entregue

- Comunicação → conexão (estado, conta, número, diagnóstico, validar, pausar, desconectar), novo disparo (modelo aprovado ou mensagem livre; filtro por perfil e congregação ou escolha manual; prévia; elegíveis e excluídos por motivo; confirmação) e histórico com cancelamento.
- Aparece somente com `KOINON_WHATSAPP_MESSAGING_ENABLED=true` e a migration aplicada. Só `gestor`.

## Arquitetura

```
Gestor → Next (server action) → RPCs SQL (membership conferida) → communication_outbox
Beat (10 s) → RabbitMQ → worker-whatsapp → koinon_whatsapp.* → graph.facebook.com
Meta → Caddy → Next /api/webhooks/whatsapp → Flask /api/v1/whatsapp/webhook → koinon_whatsapp.ingest_*
```

- Mesmo outbox e mesmas tentativas do Flow. A fila de registro é o banco; o broker leva só o "tique".
- Papéis novos: `koinon_whatsapp_gateway` (worker e Flask) e `koinon_whatsapp_operator` (só o terminal do operador). Sem `anon`, sem `service_role`.
- Token cifrado com AES-256-GCM, vinculado à organização e ao número, em schema sem leitura para usuários. Entra por prompt no terminal, nunca pelo navegador.
- O canal anterior do assistente do gestor (`WHATSAPP_CLOUD_ENABLED`) continua igual e independente.

## Regras

| Tema | Regra |
|---|---|
| Elegibilidade | consentimento `whatsapp` da finalidade, não arquivado, telefone E.164 válido, sem descadastro; telefone repetido conta uma vez. Conferida na criação e de novo antes do envio |
| Finalidade | definida no modelo; marketing nunca usa `acolhimento` |
| Mensagem livre | só com mensagem recebida nas últimas 24 h (horário informado pela Meta) |
| Opt-out | "parar", "sair", "stop", "descadastrar", "cancelar inscrição", "não quero receber": revoga as três finalidades, audita e bloqueia a fila. "voltar" só retira o bloqueio; o consentimento precisa ser registrado de novo. Erro 131050 revoga eventos e comunicados |
| Idempotência | uma linha por disparo e pessoa; chave de confirmação por prévia |
| Erro temporário (limite, indisponibilidade declarada, sem conexão) | até 5 tentativas, espera de 30 s dobrando |
| Resultado incerto (timeout, 5xx sem código, worker interrompido) | **nunca reenviado** |
| Token, permissão, pagamento ou restrição da conta | conexão vai para "Com erro" e para de enviar |
| Limites por organização | 20/min e 250/24 h (ajustáveis pelo operador) |
| Estados | "Aceita pela API" → Enviada → Entregue → Lida; só avançam. Evento adiantado é guardado e aplicado depois |
| Interrupção global | `flask whatsapp pause-all` ou `WHATSAPP_OUTBOUND_ENABLED=false` |
| Interrupção por igreja | "Pausar envios" |

Excluir um número inválido na prática (sem WhatsApp) só é possível pela falha informada pela Meta (131026).

## Credenciais necessárias

| Variável | Onde |
|---|---|
| `KOINON_WHATSAPP_MESSAGING_ENABLED` | frontend, api, worker |
| `WHATSAPP_APP_SECRET` | frontend, api |
| `WHATSAPP_WEBHOOK_VERIFY_TOKEN` | frontend |
| `KOINON_WHATSAPP_DATABASE_URL` (`sslmode=verify-full`) | api, worker |
| `KOINON_WHATSAPP_CREDENTIAL_KEY` (32 bytes, base64) | worker e terminal do operador |
| `KOINON_WHATSAPP_PROVIDER` (`mock`/`cloud`), `WHATSAPP_OUTBOUND_ENABLED`, `WHATSAPP_GRAPH_API_VERSION=v27.0` | worker |
| `KOINON_WHATSAPP_OPERATOR_DATABASE_URL` | só no terminal do operador |
| Access token de usuário do sistema, WABA ID, Phone Number ID | digitados na configuração |

Perder a chave de cifra exige configurar os tokens de novo.

## Ordem de deploy (operador)

1. Migrations pendentes, em ordem: `20261209150000`, `20261210120000`, `20261211120000`, `20261212120000`. A última altera `communication_outbox` (bloqueio curto; aplicar fora do horário de uso).
2. Criar os logins fora do repositório e conceder um papel a cada: `grant koinon_whatsapp_gateway to <login>;` e `grant koinon_whatsapp_operator to <login_operador>;`.
3. Com `KOINON_WHATSAPP_DISPATCH=false`, publicar a revisão com `update.sh`. Nada de WhatsApp sobe.
4. Criar `whatsapp-worker.env` (modo 600) a partir de `deploy/env/whatsapp-worker.env.example`, com `KOINON_WHATSAPP_PROVIDER=mock`. Preencher também `api.env` e `frontend.env`. A chave de cifra e o DSN do worker nunca vão no `worker.env`.
5. Em `production.env`: `KOINON_WHATSAPP_DISPATCH=true` e `KOINON_DB_CA_HOST_FILE`. Rodar `scripts/deploy/start.sh`: ele valida a configuração, inclui o override, sobe o `worker-whatsapp` e confere a saúde.
6. Homologar em mock. Envio real exige, com autorização expressa, `KOINON_WHATSAPP_REAL_SENDING=true` e `KOINON_WHATSAPP_PROVIDER=cloud`.

## Comandos do operador

Rodam no contêiner de disparo, que tem a chave e a CA. O DSN do operador é digitado na sessão e não é gravado:

```bash
source scripts/deploy/common.sh
compose run --rm worker-whatsapp sh
read -rs KOINON_WHATSAPP_OPERATOR_DATABASE_URL; export KOINON_WHATSAPP_OPERATOR_DATABASE_URL
flask --app app:create_app whatsapp connect --organization <uuid> --waba <id> --phone-number-id <id>
```

## Egress do worker

O worker geral continua isolado. O `worker-whatsapp` consome só a fila `whatsapp`, não publica porta e é o único com a rede `whatsapp_egress`. O código só abre conexão HTTPS com `graph.facebook.com` e não segue redirecionamentos. O Docker não filtra domínios: restrição de destino na VPS, se exigida, é regra de firewall ou proxy de saída, ainda não feita. O CI valida a topologia do Compose; não houve teste na VPS.

Webhook: a única rota pública é `/api/webhooks/whatsapp`, no Next atrás do Caddy. Flask, Redis e RabbitMQ seguem privados.

## Homologação com o número de teste oficial

1. Criar o app Business na Meta, adicionar WhatsApp e usar o número de teste; cadastrar os telefones de teste como destinatários permitidos.
2. Gerar token de usuário do sistema com `whatsapp_business_messaging` e `whatsapp_business_management`.
3. No painel, callback `https://<domínio>/api/webhooks/whatsapp`, o verify token e o campo `messages`.
4. `whatsapp connect`, como em "Comandos do operador".
5. Registrar cada modelo exatamente como aprovado: `flask --app app:create_app whatsapp template --organization <uuid> --name <nome> --language pt_BR --category utility --purpose acolhimento --body "Olá, {{1}}!" --variables primeiro_nome`
6. Com autorização expressa para envio real: `KOINON_WHATSAPP_REAL_SENDING=true` em `production.env`; `KOINON_WHATSAPP_PROVIDER=cloud` e `WHATSAPP_OUTBOUND_ENABLED=true` em `whatsapp-worker.env`; depois `start.sh`. O número é revalidado antes de qualquer envio.
7. Conferir: validação, modelo para um telefone de teste, estados entregue e lido, resposta e mensagem livre, "parar", cancelamento, pausa e assinatura inválida (401).

## Custos e limites (documentação da Meta consultada em 2026-12-08)

Não há promessa de envio gratuito nem ilimitado.

- Cobrança por mensagem **entregue**, conforme categoria e país do destinatário. Categorias: marketing, utilidade, autenticação (não suportada aqui) e serviço.
- Mensagens de serviço voltaram a ser cobradas em 01/10/2026, com 1.000 gratuitas por número ao mês. A página também indica mudança na cobrança de utilidade dentro da janela na mesma data; confirmar no painel antes de orçar. Novas tabelas em 01/01/2027. Os valores por país não foram conferidos.
- Limite de destinatários únicos fora da janela em 24 h, por portfólio: 250 no início, depois 2.000, 10.000, 100.000 e ilimitado, conforme verificação e qualidade.
- Só se envia a quem deu opt-in; modelos precisam estar aprovados e podem ser pausados por baixa qualidade.

Fontes: [pricing](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing), [messaging limits](https://developers.facebook.com/documentation/business-messaging/whatsapp/messaging-limits), [send messages](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/send-messages), [error codes](https://developers.facebook.com/documentation/business-messaging/whatsapp/support/error-codes), [webhooks](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/create-webhook-endpoint).

## Contrato para Embedded Signup (não implementado)

O fluxo futuro (v4, as anteriores foram descontinuadas) entrega um código ao backend, que o troca por token e chama o mesmo `koinon_whatsapp.operator_connect(organização, waba, número, token cifrado)`. A organização vem da sessão do gestor, nunca do retorno do navegador. Tela, tabelas e worker não mudam.

## Pendências da Sprint 02

- **Next → Flask na rede Docker**: `http://api:8000` já é aceito; faltavam as variáveis nos exemplos de ambiente, agora incluídas. O DSN dos formulários exige a CA do banco, montada na `api` pelo override do WhatsApp ou do Firebase. Sem um deles, montar o segredo manualmente.
- **Proxy confiável**: `KOINON_TRUSTED_PROXY_COUNT=1` no frontend de produção. Sem CDN na frente do Caddy.
- **Pessoa existente por nome e contato**: não inicia mais jornada; vai para revisão (`20261211120000`).
- **Consentimentos**: existentes preservados; novos continuam em revisão manual.

## Rollback

- Imediato: `whatsapp pause-all` (ver "Comandos do operador") ou `scripts/deploy/stop.sh worker-whatsapp`. Revogar o token na Meta se houver suspeita.
- Desligar o recurso: `KOINON_WHATSAPP_DISPATCH=false` em `production.env`, `KOINON_WHATSAPP_MESSAGING_ENABLED=false` em `api.env` e `frontend.env`, depois `start.sh`, que remove o `worker-whatsapp`.
- Voltar de revisão: `scripts/deploy/rollback.sh [commit]`. Para uma revisão sem o override, o script o ignora e remove o worker. A restauração automática do `update.sh` faz o mesmo.
- Mensagens em voo num worker parado viram `resultado_incerto` quando ele volta; não são reenviadas.
- As migrations só acrescentam. A versão anterior convive com elas, exceto que a tela de Automações antiga listaria linhas de disparos. Não apagar tabelas com histórico; remoção é uma nova migration.

## Validação

- Local: Vitest, Pytest, ruff, mypy, typecheck, lint, build e Playwright com fixtures sintéticas. Evidências em `docs/evidence/launch-sprint-03/`.
- Somente no CI: `whatsapp_messaging.sql`, `whatsapp_concurrency.sh`, o fluxo mock com login de menor privilégio e o Compose.

## Limitações

- Modelos são registrados manualmente; não há sincronização nem webhook de status de modelo.
- Até 1.000 pessoas por disparo e 500 na escolha manual (a lista mostra 50 por busca). Histórico: 50 disparos, contagens por estado, sem detalhe por pessoa.
- Somente texto no corpo do modelo: sem cabeçalho, mídia ou botões.
- Sem agendamento, chatbot ou IA. Sem caixa de entrada: o conteúdo recebido não é armazenado.
- Sem rotina de retenção para eventos de webhook.
- Não medido: leitor de tela, contraste automatizado, aparelho real.
- Revisão LGPD do texto de consentimento, base legal e retenção continua pendente.
