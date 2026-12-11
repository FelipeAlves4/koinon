# WA 01 · Desenho de integração com o laboratório Evolution

Status: **aprovado e implementado no repositório (ver "Revisão aprovada" abaixo); nada foi executado na VPS.** Objetivo: pareamento e envio reais em laboratório, com o menor acesso possível, **sem enfraquecer a homologação convencional** (que continua só Mock, sem Evolution, sem saída para a internet).

## Revisão aprovada (substitui o que divergir nas seções 1, 3, 5 e 6)

Novas evidências da VPS e requisitos do responsável: a Evolution já tem `CORS_ORIGIN=http://127.0.0.1:18080` (a consulta autenticada a `/instance/fetchInstances` devolve 200 com essa origem); existe a instância `salmo23-piloto` (`connecting`); `/manager` dá 404.

- **CORS:** não se altera. `KOINON_EVOLUTION_ORIGIN` = a origem já autorizada; `KOINON_EVOLUTION_BASE_URL` é independente (`http://wa-gw:9100`, o portão interno). A seção 1 fica como diagnóstico histórico.
- **Rede não restringe caminhos HTTP**, então a api **não** entra na mesma rede da Evolution (a Evolution alcançaria qualquer rota da api). Em vez disso há um **portão restritivo** `wa-gw` (Caddy da mesma imagem da borda, somente leitura, sem capacidades, 48 MB), único elo entre duas redes internas: `wa-api` (api + portão) e `wa-lab` (portão + Evolution, conectada em tempo de execução por `wa-lab.sh`).
  - Porta 9000 (lado da Evolution): só `POST /api/v1/communication/whatsapp/evolution/webhook`, corpo ≤ 1 MB, encaminhado a `api:8000`; todo o resto 404. O segredo compartilhado continua sendo conferido pelo Flask.
  - Porta 9100 (lado da api): só as 7 operações que o adaptador usa (`/instance/create`, `connectionState`, `connect`, `fetchInstances`, `logout`, `/message/sendText`, `/webhook/set`), todas para `evolution-lab:8080`; o resto 403. Sem registro de acesso (os cabeçalhos carregam chave e segredo).
- **Implementação:** `deploy/homologation/compose.wa-lab.yaml`, `wa-lab/Caddyfile`, `wa-lab/probe.mjs`, `wa-lab.sh` (`status|check|on|probe|off`), `env/wa-lab.env.example`, `lib.sh` (`HML_WA_LAB=1` só por comando; `guard_identity` recusa a variável herdada), `policy-check.py --wa-lab --wa-caddy`, `policy-selftest.py` (70 mutações) e a etapa de CI `wa-lab` com `ci/evolution-stub.mjs`. O `compose.yaml` e a política padrão **não mudaram**.
- **Porta da homologação:** só lida (`HML_EDGE_PORT`), nunca alterada; `wa-lab.sh check` recusa uma Evolution que publique a mesma porta host da borda ou qualquer porta fora do loopback.
- **Desligar:** `wa-lab.sh off` desconecta a Evolution (sem tocar no contêiner), remove portão e redes `wa-*` e recria a api só com o `compose.yaml` padrão (Mock, sem `KOINON_EVOLUTION_*`).
- **Caveat aberto:** a Evolution pode recusar um destino de webhook interno sem ponto (`http://wa-gw:9000/...`); só o teste real confirma.

## 1. O `Not allowed by CORS` (500) é esperado e se corrige na Evolution

A Evolution 2.3.8 rejeita qualquer requisição cuja `Origin` não esteja em `CORS_ORIGIN`, inclusive requisição **sem** `Origin` (um `curl` simples). O adaptador do Salmo23 sempre envia `Origin: $KOINON_EVOLUTION_ORIGIN` (`evolution.py`), então a configuração correta é **uma origem fixa e exata**, nunca `*`:

- Valor sugerido (arbitrário, sem DNS): `http://salmo23-api.wa-lab`.
- Evolution: `CORS_ORIGIN=http://salmo23-api.wa-lab` (mesmo valor em `KOINON_EVOLUTION_ORIGIN` do Salmo23). Mudar variável de ambiente exige **recriar apenas o contêiner** da Evolution (volumes e banco intactos), depois do backup da Fase 2 do roteiro.

Confirmação somente leitura (a chave fica só na variável do shell, nunca impressa):

```bash
D="sudo docker"
AK="$($D exec <LAB> printenv AUTHENTICATION_API_KEY)"
curl -s -o /dev/null -w 'sem Origin:        %{http_code}\n' -H "apikey: $AK" http://127.0.0.1:18080/instance/fetchInstances
curl -s -o /dev/null -w 'Origin do Salmo23: %{http_code}\n' -H "apikey: $AK" -H "Origin: http://salmo23-api.wa-lab" http://127.0.0.1:18080/instance/fetchInstances
$D inspect -f '{{range .Config.Env}}{{println .}}{{end}}' <LAB> | cut -d= -f1 | grep -i -E 'CORS|AUTHENTICATION|SERVER_URL'
unset AK
```

Esperado agora: `500` e `500`. Depois de `CORS_ORIGIN` correto: `500` (sem Origin) e `200`. Se a segunda continuar 500, o nome da variável difere na imagem: cole só os **nomes** acima.

## 2. Por que não ligar a Evolution direto na homologação convencional

`policy-check.py` proíbe de propósito: serviço `evolution`, variáveis `KOINON_EVOLUTION_*`, provedor `evolution` e redes `external`; e o CI prova "api sem variáveis de provedores reais" e "sem saída para a internet". Isso protege a homologação contra o risco desta integração e **não será alterado**.

## 3. Desenho: perfil opcional `wa-lab` (overlay), desligado por padrão

```
 homologação (projeto koinon-hml)                laboratório Evolution (projeto existente)
 ┌────────────┐   rede core (sem internet)       ┌──────────────┐  rede própria (com internet,
 │ web ── api │                                  │  evolution   │  só para o WhatsApp)
 └────────────┘                                  │  postgres    │
        api ──► rede  koinon-hml_wa-lab ◄──────► │  redis       │
               (internal: true, criada pelo      └──────────────┘
                Compose do hml, só api + evolution)
```

- **Rede dedicada `wa-lab`**: definida no overlay `compose.wa-lab.yaml`, `internal: true` (sem rota externa), pertencente ao projeto `koinon-hml` (não é `external`). Somente a **api** entra por Compose; a **Evolution** entra em tempo de execução: `docker network connect --alias evolution-lab koinon-hml_wa-lab <LAB>`. Nenhum outro serviço do hml (db, auth, rest, edge, web) fica nela; a api continua sem internet.
- **Acesso mínimo**: api → `http://evolution-lab:8080` (API da Evolution) e Evolution → `http://api:8000/api/v1/communication/whatsapp/evolution/webhook` (um único caminho, protegido por segredo compartilhado ≥ 32 caracteres, comparado em tempo constante). A Evolution **não** alcança db, auth, rest nem web.
- **Segredos fora do `hml.env`**: `config/wa-lab.env` (modo 600): `KOINON_WHATSAPP_CONNECTIONS_PROVIDER=evolution`, `KOINON_EVOLUTION_ENABLED=true`, `…_BASE_URL=http://evolution-lab:8080`, `…_ORIGIN=http://salmo23-api.wa-lab`, `…_API_KEY`, `…_WEBHOOK_SECRET`, `…_WEBHOOK_URL`. Sem o arquivo e sem `HML_WA_LAB=1`, nada disso existe; desligar o perfil = voltar ao Mock com `up.sh`.
- **Política em dois modos**: `policy-check.py` (padrão) continua idêntico e estrito. Novo modo `--wa-lab` valida o compose **mesclado** e aceita exatamente: uma rede extra `wa-lab` interna, anexada só à api; as variáveis `KOINON_EVOLUTION_*` só na api; provedor `evolution` só na api; nada mais. O CI renderiza e valida o overlay (estático, sem WhatsApp real) para que a exceção seja provada, não presumida.
- **Isolamento do painel**: a Evolution segue em `127.0.0.1:18080` para a operação; o painel e a API dela não saem pelo Tailscale. O QR Code é gerado pela api do Salmo23 e mostrado só ao gestor na origem privada.
- **Mock preservado**: com o perfil desligado, a homologação é exatamente a que o CI provou. Durante o teste o provedor global é Evolution (limitação atual: um provedor ativo por vez); o seletor explícito por igreja vem depois.

## 4. Pontos de atenção

1. **Porta `18080`**: a Evolution já usa `127.0.0.1:18080`; a borda do hml também usa uma porta de loopback definida em `HML_EDGE_PORT`. Se for a mesma, o `up.sh` recusa subir (o preflight exige porta livre). Use uma porta diferente em `HML_EDGE_PORT`.
2. **Webhook para endereço interno**: a Evolution 2.3.8 deve aceitar `http://api:8000/…` (host de rede privada); **não verificado** até o teste. Se recusar, a alternativa é publicar a api só na rede `wa-lab` com o mesmo alias.
3. **Limites reais**: um número, uma instância; sem disparo em massa; cada envio exige pessoa sintética com consentimento. Riscos da via não oficial (desconexão, bloqueio, quebra por atualização) continuam valendo.
4. **Pendente antes de qualquer uso comercial** (fora desta etapa): termo de ciência versionado e auditável; onboarding da Meta Cloud (oficial, recomendada).

## 5. O que muda no repositório (a implementar com sua aprovação)

| Arquivo | Mudança |
| --- | --- |
| `deploy/homologation/compose.wa-lab.yaml` | novo; só rede `wa-lab` + env da api via `wa-lab.env` |
| `deploy/homologation/lib.sh` (`dc`) | com `HML_WA_LAB=1` e `config/wa-lab.env` presente, acrescenta `--file` e `--env-file` |
| `deploy/homologation/policy-check.py` | modo `--wa-lab` (regras acima); modo padrão **inalterado** |
| `deploy/homologation/ci/stage.sh` | estágio estático que renderiza e valida o overlay |
| `docs/operations/wa01-evolution-lab.md` | Fase 4 detalhada com os comandos finais |

Nada disso toca produção, `compose.yaml` ou o comportamento padrão. Estimativa: uma rodada de CI da homologação (~15 min) para provar o overlay.

## 6. Ordem para chegar logo ao envio real

1. Corrigir o CORS (seção 1).
2. Aprovar este desenho → eu implemento o overlay e o modo de política, e o CI prova.
3. Você atualiza a homologação para o SHA aprovado (roteiro já entregue), cria `wa-lab.env` e conecta a Evolution à rede `wa-lab`.
4. Pareamento por QR e envio com o número de teste exclusivo (Fase 5 do roteiro).
