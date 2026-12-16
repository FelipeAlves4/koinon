# Campanhas na VPS: diagnóstico e ativação controlada

Escrito em 2026-12-16 a partir do repositório (`main` @ `167441f`). **A VPS, o Supabase remoto e os arquivos `.env` reais não foram consultados**, e nenhum comando daqui foi executado. A combinação de overlays não foi validada com Docker. Cada fase que altera produção exige autorização explícita. Complementa `evolution-campaigns.md` e `evolution-pilot-runbook.md`.

## Três riscos antes de qualquer mudança

1. **O piloto Evolution registrado no runbook vence em `2026-12-22 23:59:59 UTC`.** Depois disso o banco recusa canal e envio Evolution da organização piloto. Confirme a linha real (fase 0). Renovar exige nova aprovação.
2. **Aplicar só o overlay de campanhas pode derrubar a conexão que funciona.** Ele não define `KOINON_WHATSAPP_CONNECTIONS_PROVIDER` (o padrão da API é `disabled`) nem `KOINON_EVOLUTION_SINGLE_SEND_ENABLED`, que o overlay de conexão define. Use os dois overlays juntos, conexão primeiro. Os segredos de `evolution-campaign-api.env` e `evolution-campaign-worker.env` (idempotência, chave da API Evolution, webhook) precisam ser **iguais** aos de `evolution-connection-api.env`; valores novos quebram o webhook e a idempotência da conexão atual.
3. **A lista de destinatários permitidos não limita campanhas.** `evolution_campaign_pilot_recipients` é conferida apenas no envio individual. Numa campanha, o limite é o piloto da organização, o consentimento e quem o gestor selecionar. Um primeiro teste precisa escolher os destinatários à mão.

## Por que as campanhas aparecem desativadas

| Sintoma | Causa | Onde |
|---|---|---|
| Sem Central, só a tela antiga de modelos | `KOINON_WHATSAPP_CENTER_UI_ENABLED` ausente | frontend |
| Aviso "Criação de rascunhos desativada" | `KOINON_WHATSAPP_CAMPAIGN_DRAFTS_ENABLED` ausente | frontend |
| Aviso "autorização de disparos está desativada" | `KOINON_WHATSAPP_CAMPAIGN_AUTHORIZATION_ENABLED` ausente | frontend |

`docker-compose.production.yml` entrega ao `frontend` somente `frontend.env` e um bloco `environment` sem essas três variáveis. `production.env` só serve para interpolar o compose: **defini-las apenas ali não tem efeito**. Elas precisam estar em `/opt/koinon/config/frontend.env`.

Não acrescente essas variáveis ao bloco `environment` do compose com padrão `false`: isso sobrescreveria um valor já ativo em `frontend.env`.

## Fase 0: diagnóstico somente leitura

```bash
cd /opt/koinon/app && git rev-parse HEAD
docker compose ls
# Quais arquivos compose criaram a API em uso (mostra se há overlay de conexão ou de campanhas):
docker inspect "$(docker ps -qf label=com.docker.compose.project=koinon -f label=com.docker.compose.service=api)" \
  --format '{{ index .Config.Labels "com.docker.compose.project.config_files" }}'
# Somente interruptores, nunca segredos:
for svc in frontend api; do
  c="$(docker ps -qf label=com.docker.compose.project=koinon -f label=com.docker.compose.service=$svc)"
  for v in KOINON_WHATSAPP_CENTER_UI_ENABLED KOINON_WHATSAPP_CAMPAIGN_DRAFTS_ENABLED \
           KOINON_WHATSAPP_CAMPAIGN_AUTHORIZATION_ENABLED KOINON_WHATSAPP_CONNECTIONS_ENABLED \
           KOINON_WHATSAPP_CONNECTIONS_PROVIDER KOINON_EVOLUTION_ENABLED KOINON_EVOLUTION_COMMERCIAL_ENABLED \
           KOINON_EVOLUTION_SINGLE_SEND_ENABLED KOINON_EVOLUTION_CAMPAIGNS_ENABLED WHATSAPP_OUTBOUND_ENABLED; do
    printf '%s %s=%s\n' "$svc" "$v" "$(docker exec "$c" printenv "$v" 2>/dev/null || echo '(ausente)')"
  done
done
supabase migration list    # esperado até 20261229120000
```

No banco, com o acesso administrativo aprovado:

```sql
select organization_id, enabled, valid_until, valid_until > now() as vigente
  from koinon_whatsapp.evolution_campaign_pilots;
```

Registre o resultado. Não use `docker compose config` sem `--quiet` nem `docker inspect` completo em registros: ambos imprimem segredos.

## Fase 1: preservar o que funciona

1. Anote o estado atual da conexão na tela (conectado, número) e os overlays em uso.
2. Copie `production.env`, `frontend.env` e os arquivos `evolution-*.env` para um diretório `0700`, mantendo `0600`.
3. Rode `backup-db.sh` (e `--verify`) e `backup-evolution.sh`.
4. Registre a imagem em uso (`KOINON_VERSION`) para o rollback.
5. Não pare nem recrie o projeto Evolution e não remova volumes.

## Fase 2: liberar só a interface (sem disparo)

Em `frontend.env`: `KOINON_WHATSAPP_CENTER_UI_ENABLED=true`, `KOINON_WHATSAPP_CAMPAIGN_DRAFTS_ENABLED=true`, `KOINON_WHATSAPP_CAMPAIGN_AUTHORIZATION_ENABLED=false`. Recrie **apenas** o frontend, com os mesmos `-f` e `--env-file` descobertos na fase 0:

```bash
docker compose -p koinon --env-file /opt/koinon/config/production.env \
  -f docker-compose.production.yml <overlays da fase 0> up -d --no-build --no-deps frontend
```

Confira: a Central abre, a conexão continua conectada, um rascunho é salvo e revisado, e a confirmação aparece bloqueada.

## Fase 3: instalar o runtime, ainda desligado

Pré-requisitos (bloqueios de `evolution-campaigns.md`, todos pendentes até prova em contrário): saída de rede do worker restrita e testada, prazo e rotina de retenção do conteúdo, revisão jurídica da integração não oficial, piloto vigente.

```bash
FILES="-f docker-compose.production.yml \
  -f deploy/production/docker-compose.evolution-connection.example.yml \
  -f deploy/production/docker-compose.evolution-campaigns.example.yml"
docker compose -p koinon --env-file /opt/koinon/config/production.env $FILES config --quiet
docker compose -p koinon --env-file /opt/koinon/config/production.env $FILES \
  up -d --no-build --no-deps api evolution-gateway worker-whatsapp-evolution worker-evolution-scheduler
```

Mantenha `KOINON_EVOLUTION_CAMPAIGNS_ENABLED=false` e `WHATSAPP_OUTBOUND_ENABLED=false`, e mantenha os valores atuais dos demais interruptores. Recriar a API interrompe o webhook por alguns segundos. Repita a fase 0: o provedor deve continuar `evolution` e a conexão, conectada.

Ensaie antes este passo na homologação (`wa-campaigns.sh`), que usa provedor de teste.

## Fase 4: ativação controlada (autorização separada)

1. Confirme pessoas, consentimento vigente e finalidade. Comece com um destinatário da própria equipe.
2. Confirme ou renove a linha do piloto, com validade curta.
3. `KOINON_EVOLUTION_CAMPAIGNS_ENABLED=true` e `WHATSAPP_OUTBOUND_ENABLED=true` para API, worker e agendador; recrie os três.
4. Por último, `KOINON_WHATSAPP_CAMPAIGN_AUTHORIZATION_ENABLED=true` em `frontend.env`; recrie o frontend.
5. O gestor autoriza a campanha na tela. Nenhum agente envia mensagem.
6. Acompanhe o histórico da campanha e os logs do worker. Resultado incerto não é reenviado automaticamente.

## Desligamento de emergência

1. `KOINON_WHATSAPP_CAMPAIGN_AUTHORIZATION_ENABLED=false` no frontend.
2. `KOINON_EVOLUTION_CAMPAIGNS_ENABLED=false` e `WHATSAPP_OUTBOUND_ENABLED=false`; recrie API, worker e agendador com os mesmos `FILES`.
3. Se não for possível confirmar, pare só `worker-whatsapp-evolution` e `worker-evolution-scheduler`.
4. Pause a campanha ou revogue o piloto no banco.

Não desligue `KOINON_EVOLUTION_ENABLED` nem as conexões se o objetivo for manter o envio individual e o pareamento. Uma requisição já entregue ao provedor não pode ser recolhida.
