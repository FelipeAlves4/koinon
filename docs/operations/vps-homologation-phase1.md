# Homologação na VPS · Fase 1 (infraestrutura preparada, nada executado)

Data: 2026-12-10. Branch local `homologation/aud-02-local` (não publicada). Base: `29988db` e `vps-homologation-feasibility.md`.
Escopo desta fase: **somente arquivos no repositório local**. Nada foi instalado, copiado ou alterado na VPS; Tailscale não foi instalado; firewall intocado; sem migrations remotas.

**Estado honesto:** a pilha **nunca foi executada**. O PC não tem Docker, então `docker compose config`, build e subida não rodaram. O que foi validado é estático (ver seção 5). A configuração de GoTrue/PostgREST/Postgres foi escrita a partir das imagens fixadas pelo CI, mas só será provada na primeira execução (fase 2, com autorização).

## 1. Arquivos (todos em `deploy/homologation/`)

| Arquivo | Função |
|---|---|
| `compose.yaml` | Projeto Compose `koinon-hml`: db, auth, rest, edge, web, api (+ `tools` sob perfil, uso único) |
| `Caddyfile` | Borda: HTTP `:8080` (para o `tailscale serve` da fase 2) e HTTPS interno `hml-supabase.internal` (CA local) |
| `db/roles.sql`, `db/jwt.sql` | Inicialização do Postgres descartável (senhas dos papéis internos, segredo JWT) |
| `env/hml.env.example` | Modelo do arquivo real `/opt/koinon-hml/config/hml.env` (modo 600, fora do Git). **Porta em branco de propósito** |
| `gen-secrets.py` | Gera todos os segredos descartáveis (chave ES256, JWKS, chaves anon/service, senhas) dentro da imagem do backend, sem rede |
| `create-users.mjs` | Cria as 4 contas sintéticas pela API admin do Auth, só na rede interna |
| `lib.sh` | Trava de identidade, `dc()` com projeto fixo, medições, saúde da produção, portas usadas |
| `preflight.sh` | Verificações preventivas (modos init/build/run/status) |
| `init.sh` | Gera segredos em `hml.env` (nunca sobrescreve) e o arquivo de contas |
| `up.sh` | Preflight, build vigiado, migrations, seed, subida em ordem, fumaça, saúde da produção |
| `status.sh [--smoke]` | Diagnóstico somente leitura; `--smoke` valida respostas e ausência de porta fora do loopback |
| `down.sh [--purge [--images]]` | Encerra só o projeto; purge exige digitar o nome do projeto |
| `policy-check.py`, `policy-selftest.py` | Verificador estático da política do Compose e seu autoteste (32 mutações) |

Reutiliza, sem alterar: `supabase/migrations/*.sql`, `supabase/tests/auth_e2e_seed.sql`, `scripts/homologation/{roles,seed-church}.sql`, `Dockerfile`, `backend/Dockerfile`.

## 2. Arquitetura

```
 (fase 2) Tailscale serve  HTTPS 443  ──►  127.0.0.1:<HML_EDGE_PORT>   ← única porta publicada, só loopback
                                              │ rede ingress
                                           [edge: Caddy]
                          :8080 ─► web:3000                hml-supabase.internal (HTTPS, CA local)
                                      │                         ├─ /auth/v1 ─► auth:9999
                                      ▼                         └─ /rest/v1 ─► rest:3000
                                  api:8000 (Flask, KOINON_ENV=test, WhatsApp = Mock)
        redes internas (sem saída p/ internet): core = web, api, auth, rest, edge · data = db, auth, rest, api
```

- Imagens do Supabase são as **mesmas fixadas pelo CI** (postgres 17.11.0.018, gotrue v2.197.0, postgrest v16.5) e já existem na VPS. Não usamos o Supabase CLI: ele publica 54321/54322 em `0.0.0.0` (visto na fase 0), incompatível com "sem exposição pública". Kong é substituído por rotas do Caddy.
- O app recusa Supabase em `http` em produção; por isso o HTTPS interno com CA local montada somente-leitura em `web` e `api`. O navegador nunca fala com o Supabase.
- O Flask só aceita tokens ES256/RS256 via JWKS; o Auth é configurado com chave ES256 gerada por `gen-secrets.py` (o `create-users.mjs` confere que o token emitido é ES256).
- `KOINON_ENV=test`: o Mock de WhatsApp só funciona em development/test, e assim nenhum segredo/credencial de produção é necessário. Efeito colateral: o modo `test` não exige `sslmode=verify-full` nos DSNs internos (rede interna isolada).
- Sem Redis/RabbitMQ/Celery: confirmado em `health.py` (dependência não configurada = `not_configured`, readiness continua `ready`) e em `rate_limit.py` (cai para memória em development/test). Consequência: limite de taxa por processo (2 workers) em vez de global; irrelevante para homologação.
- Nomes, redes, volumes, imagens (`koinon-hml/*:<commit>`), bancos e credenciais são exclusivos; `container_name`, redes/volumes `external` e `name:` fixos são proibidos pelo verificador.

## 3. Estimativa de recursos

Dados reais da VPS (fase 0 + inventário): 7,9 GB totais, ~5,4 GB disponíveis, 2 vCPU, 65 GB livres; todos os contêineres atuais somam ~1,5 GB.

| Serviço | Limite CPU / mem | Uso esperado |
|---|---|---|
| db | 0,50 / 512 MB | 100–300 MB |
| auth | 0,25 / 192 MB | ~40 MB |
| rest | 0,25 / 128 MB | ~20 MB |
| edge | 0,25 / 96 MB | ~15 MB |
| web | 0,75 / 512 MB | 100–200 MB |
| api | 0,75 / 512 MB | 100–200 MB |
| **Teto somado** | 2,75 CPU (compartilhadas) / **1,95 GB** | **~0,4–1,0 GB** |

Build do Next: pico estimado 1,5–2,5 GB, por isso o preflight exige 3,5 GB disponíveis para construir e `up.sh` cancela o build se a memória cair abaixo de 1,5 GB. Disco: imagens novas ~1,2 GB (as do Supabase já existem) + ~1 GB de build cache. Estimativas, **não medidas**.

## 4. Verificações preventivas (preflight, aborta antes de alterar qualquer coisa)

| Risco | Verificação |
|---|---|
| Colisão de porta | `HML_EDGE_PORT` obrigatória, 1024–65535, fora da lista proibida (22, 80, 443, 3000, 8000, 5432, 543xx…), livre em `ss` **e** em todas as portas publicadas por qualquer contêiner (inclusive parados) |
| Memória insuficiente | disponível ≥ 2500 MB (rodar) / 3500 MB (construir); swap ≤ 25 %; carga 1 min ≤ 1,0; build cancelado < 1500 MB |
| Disco | ≥ 20 GB livres |
| Projeto errado | nome fixo `--project-name koinon-hml`; aborta se `COMPOSE_PROJECT_NAME/FILE/PROFILES`, `DOCKER_HOST/CONTEXT` estiverem definidos; recusa rodar em `/opt/koinon/app` (checkout de produção) e exige checkout limpo em `/opt/koinon-hml/app` |
| Rede/volume compartilhado | todo `koinon-hml_*` precisa ter o rótulo do projeto; contêineres de fora anexados a redes do projeto abortam; contêiner `koinon-hml-*` fora do projeto aborta |
| Credencial de produção | `hml.env` só aceita `HML_*`, modo 600, e é recusado se citar Supabase hospedado, Firebase, Google, Meta, Redis, RabbitMQ ou `/opt/koinon/`; todos os segredos são gerados novos |
| Flags incompatíveis | `policy-check.py` sobre o Compose **renderizado**: `KOINON_ENV=test`, provedor `mock`, nada de Evolution/Gemini/Firebase/service-role/Redis/Rabbit |
| Impacto na produção | saúde (somente GET em loopback) conferida antes, depois da subida e no `down.sh`; falha da produção aborta |
| Exposição | `status.sh --smoke` falha se alguma porta do projeto estiver fora do loopback |

Comandos globais: nenhum. Não há `prune`, `rm` por padrão de nome nem `-f`. `down.sh` opera só via `compose -p koinon-hml`.

## 5. Validações realizadas (neste PC, sem Docker)

- `bash -n` nos 6 scripts: sintaxe OK. `node --check` e `py_compile`: OK. `shellcheck` não disponível (não rodou).
- Compose lido com `js-yaml` e submetido a `policy-check.py`: **política cumprida**; `--raw` no Compose e no Caddyfile e `--env` no modelo de env: sem referência a produção e só `HML_*`.
- `policy-selftest.py`: 32 mutações perigosas (porta do banco publicada, 0.0.0.0, rede/volume externos, socket do Docker, `/opt/koinon/config`, `KOINON_ENV=production`, Evolution, Redis, limites removidos, etc.): **32/32 reprovadas**.
- `gen-secrets.py` executado localmente: token ES256 assinado com a chave privada valida com a pública do JWKS (issuer/audience), chaves anon/service validam com o segredo legado, chave `oct` do JWKS coincide com o segredo. Saída descartada, nada gravado.
- **Não rodou:** `docker compose config`, build das imagens, subida, migrations, seed, `create-users.mjs`, preflight/up/status/down em Linux, healthchecks, handshake TLS interno. Nada disto foi homologado.

## 6. Limitações e riscos conhecidos

1. Variáveis do GoTrue/PostgREST/Postgres, o `read_only` + `cap_drop` e os healthchecks (`wget` no gotrue, `postgrest --ready`) foram escritos de memória das imagens; podem exigir ajuste na primeira execução (por isso a fase 2 começa com `compose config` e subida só de `db`).
2. `edge` usa CA interna do Caddy: o app só confia nela via `NODE_EXTRA_CA_CERTS`/`SSL_CERT_FILE`; se o Node 22 não ler o arquivo montado, o login falha (sintoma claro; sem efeito na produção).
3. `KOINON_ENV=test` em um host de rede privada: aceitável por estar isolada, mas é um ambiente de teste, **não** espelho de produção (sem `verify-full`, sem Redis).
4. A migration roda como `postgres` na imagem do Supabase; se alguma exigir extensão ausente, `up.sh` aborta no ponto exato (transação por arquivo) e `down.sh --purge` zera.
5. Memória: o build do Next é o maior risco para a produção (VPS de 8 GB, sem limite nos outros contêineres). Mitigado pelo piso e pelo vigia, não eliminado; recomenda-se construir em horário de baixo uso.
6. O Docker `stats` e `ss` precisam de sudo/Docker; os scripts usam `sudo docker` e pedem a senha do operador (nunca a leem).
7. `seed-church.sql` continua nunca executado (mesmo risco da fase local).
8. Pendências do inventário: coluna de portas do `docker ps` e o que escuta em `0.0.0.0` ainda não conhecidos; por isso **nenhuma porta final foi definida**.

## 7. Rollback

- Pilha no ar: `deploy/homologation/down.sh` (preserva dados) ou `down.sh --purge --images` (remove contêineres, redes e volumes `koinon-hml_*` e as imagens `koinon-hml/*:<commit>`).
- Arquivos: `down.sh --purge-files` remove só os arquivos conhecidos de config/estado (sem `rm -r`, caminho literal `/opt/koinon-hml`, sem link simbólico). O checkout `/opt/koinon-hml/app` é apagado à mão pelo operador, depois de conferir o caminho; produção em `/opt/koinon` nunca é tocada.
- Repositório local: nenhum commit foi publicado; basta descartar os commits da branch local.
- Nada de produção precisa ser desfeito: não há alteração nela. Conferir `curl 127.0.0.1:18000/health/ready` e `127.0.0.1:13000/` (200) ao final.

## 8. Requisitos para liberar a fase 2

1. Autorização explícita e nova do Felipe para a fase 2.
2. Inventário Docker **completo**, incluindo `docker ps` com Portas e o que escuta em `0.0.0.0` (80/443 pelo Caddy de produção; confirmar 54321/54322/54324 do stack CLI); só então escolher `HML_EDGE_PORT` e registrá-la.
3. Leitura somente leitura de `/home/koinon/labs` (padrão auth-lab TLS) para não conflitar.
4. Decisão sobre Tailscale (instalação não autorizada até agora): nome do host na tailnet, ACL restrita aos aparelhos do Felipe, `tailscale serve` apontando para `127.0.0.1:<porta>`; só então fixar `HML_APP_ORIGIN`.
5. Checkout limpo e revisado de um commit em `/opt/koinon-hml/app` (diretórios 700 criados pelo operador).
6. Janela de baixo uso e plano de interrupção: `status.sh` e `down.sh` à mão; saúde da produção 200 antes de iniciar.
7. Primeira execução incremental com o operador acompanhando: `compose config` + preflight, depois `db`, depois o resto, corrigindo os itens da seção 6.
8. Fases 3+ (dados, roteiro no celular) seguem bloqueadas até a fase 2 passar.
