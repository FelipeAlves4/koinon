# Homologação AUD-02 · integração e revisão estática da infraestrutura

Data: 2026-12-10. Branch `homologation/aud-02-integration` = base aprovada do Codex (`167b372`, `launch/pre-launch-remediation-01`) + merge de `homologation/aud-02-local` (fase 1 em `a1396bb`). As duas branches de origem estão intactas. Escopo: integração local e revisão **estática**. Nada foi executado, publicado, instalado ou alterado na VPS.

## 1. Integração

- Merge sem conflitos (HANDOFF incluído: as duas entradas coexistem). Nenhum arquivo do Codex foi alterado pela integração; os arquivos dele e os de homologação não se sobrepõem (`deploy/homologation/**`, `scripts/homologation/**` e docs de operação de um lado; `src/`, `supabase/`, `tests/`, CI do outro).
- A migration `20261216120000_pre_launch_remediation_01.sql` está na árvore. `up.sh` aplica `supabase/migrations/*.sql` em ordem **somente no banco descartável `koinon-hml`** e agora aborta se `public.enroll_care_journey_result` ou `public.save_person_checked` não existirem depois.
- Compatibilidade do seed: a migration só adiciona a coluna anulável `journeys.enrollment_request_id`, um índice único parcial (só linhas com a chave) e funções novas. `seed-church.sql` insere jornadas legadas (`definition_version_id` nulo) e pessoas por `INSERT` direto, sem tocar o que mudou; as jornadas versionadas do teste humano nascem pela RPC nova. Leitura estática apenas; o seed continua nunca executado.

## 2. Revisão da infraestrutura contra os contratos do projeto

| Tema | Contrato local consultado | Resultado |
|---|---|---|
| Navegador fala com o Supabase? | `createBrowserClient` existe só em `src/lib/supabase/client.ts`, **sem nenhum importador**; todo acesso é `server.ts`/`proxy.ts`; `next.config.ts` não tem CSP/connect-src do Supabase | **Não.** `https://hml-supabase.internal` só é resolvido por `web` e `api` dentro do Compose; o celular nunca precisa dele. Confirmar na 1ª execução: nenhum bundle de `.next/static` contém `hml-supabase` |
| Chaves/JWT | `backend/.../auth.py`: só RS256/ES256 via JWKS em `{SUPABASE_JWT_ISSUER}/.well-known/jwks.json`; CI usa `anon` legado de `supabase status` e chave ES256 (`generate_signing_key.mjs`, `signing_keys_path`) | Compatível: `gen-secrets.py` gera o mesmo formato (JWK EC P-256 com `kid`), anon/service HS256 legados, JWKS com `oct`+EC. Validado localmente (token ES256 assinado/verificado). O app usa `auth.getUser()` (chama o Auth) e o Flask valida por JWKS |
| Issuer | CLI emite `iss = <API_URL>/auth/v1` | `API_EXTERNAL_URL=https://hml-supabase.internal/auth/v1` = `SUPABASE_JWT_ISSUER` |
| Variáveis do web/api | `deploy/env/*.example`, `config.py`, `process.env.*` em `src/`, CI (linhas 207-255) | Nomes conferidos um a um. **Corrigido:** faltava `KOINON_WHATSAPP_SIMULATION_ENABLED=true` no `web` (o BFF só repassa `/simulate` com ela, como no CI) |
| Mock WhatsApp | CI cria o papel `koinon_center_*` e exporta `CONNECTIONS_ENABLED/PROVIDER=mock/MOCK_ENABLED/SIMULATION_ENABLED/IDEMPOTENCY_SECRET/DATABASE_URL` | Igual em `compose.yaml` e `roles.sql`; `KOINON_ENV=test` é o que habilita o Mock |
| Padrão de endurecimento | `docker-compose.production.yml` (web/api): `read_only`, tmpfs `/tmp`, volume `next-cache` em `/app/.next/cache`, `cap_drop ALL`, `no-new-privileges`, limites, healthchecks | `web`/`api` seguem o mesmo padrão já provado em produção (diferença: rede `core` interna, sem saída externa) |
| Origem HTTPS e CSRF | `isSameOrigin` exige `Origin` === `KOINON_APP_ORIGIN` (sem barra final) e `Sec-Fetch-Site: same-origin`; `publicOrigin` exige https | `HML_APP_ORIGIN` é validado (https, sem path, sem localhost) e repassado a `web`, CORS do Flask e `SITE_URL` do Auth. Ações de servidor do Next comparam `Origin` com `Host`/`X-Forwarded-Host`: o Caddy preserva o `Host`; **não provado** que o `tailscale serve` também preserva (checklist) |
| Cookies | `@supabase/ssr` 0.12.7, `server.ts`/`proxy.ts` repassam as opções do pacote | Em HTTPS funcionam; o app não define `Secure` explicitamente (igual produção). Provar no aparelho |
| Confiança na CA interna | Node: `NODE_EXTRA_CA_CERTS`; Flask: `urlopen` com contexto padrão → OpenSSL lê `SSL_CERT_FILE` | Ambos montados de `/pki/caddy/pki/authorities/local/root.crt` (volume do Caddy, somente leitura). **Não provado** (checklist) |
| DNS interno | alias de rede `hml-supabase.internal` no `edge`, rede `core` | Resolve só dentro de `core`; sem DNS público nem `/etc/hosts` |
| Ordem de subida | `up.sh` | db → auth → migrations → contas/seed → rest, edge, api, web (`--wait` com healthchecks). Sem ciclos: edge não depende de ninguém; api e web esperam edge |
| Imagens Supabase | contratos do CI: mesmas tags; variáveis `GOTRUE_*`/`PGRST_*` conferidas com o padrão do Compose oficial de self-hosting (mounts `init-scripts/99-*.sql`, `POSTGRES_HOST=/var/run/postgresql`, `command … config_file`) | Confrontado, não executado. **Corrigido:** `psql` por TCP local (`-h 127.0.0.1`) em vez do socket; removido `GOTRUE_SMTP_HOST` vazio |
| Acesso externo exigido | build do Next/pip baixam dependências (npm/PyPI) | Só no **build**. Em execução, `core` e `data` são `internal: true`; `edge` está também em `ingress` (saída) apenas para o Docker publicar a porta; nenhum serviço de runtime chama a internet |
| Exposição indevida | `compose.yaml`, `policy-check.py` | Única porta publicada: `edge`, em `${HML_BIND_ADDR}` fixo `127.0.0.1`. Banco, Auth, REST e `tools` sem porta; sem Kong, Studio, Mailpit ou API admin acessíveis; segredos só em `hml.env` (600) e no `environment` dos serviços |

## 3. Problemas identificados (e destino)

1. `web` sem `KOINON_WHATSAPP_SIMULATION_ENABLED` → **corrigido**.
2. `KOINON_TRUSTED_PROXY_COUNT=2` supunha que o `tailscale serve` acrescenta X-Forwarded-For; se não acrescentar, o endereço do cliente fica indefinido (`clientAddress` exige o salto) → padrão **1**, a confirmar na 1ª execução.
3. `psql` via socket Unix podia falhar por `pg_hba` → **corrigido** (TCP local com `PGPASSWORD` do contêiner).
4. Faltava garantir a migration da remediação antes de liberar o app → **verificação adicionada** no `up.sh`.
5. Documento previa `rm -rf /opt/koinon-hml` → **removido**; `down.sh --purge-files` remove só arquivos conhecidos (sem `-r`, caminho literal, sem symlink, dono, sem contêineres do projeto).
6. Funnel do Tailscale: nada impedia → `preflight.sh` falha se `tailscale funnel/serve status` mostrar Funnel ligado; regra de operação: só `tailscale serve`, nunca `funnel`; ACL da tailnet sem o atributo `funnel` para o nó.
7. **Chave `anon` embutida no build** (`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` entra no bundle do servidor em tempo de build). Consequência: a imagem do `web` é específica do ambiente (afeta a estratégia de build, seção 4).
8. Não resolvido, só registrado: `edge` e o limite de taxa por processo (sem Redis); `seed-church.sql` nunca executado; versões `postgrest v16.5`/`gotrue v2.197.0` vêm do CI e do inventário, não foram rodadas aqui.

Varredura de comandos nos scripts: não há `prune`, `docker rm/rmi/stop/kill` por padrão, `volume/network rm`, `xargs`, `chown/chmod -R`, `ufw`, `iptables`, `systemctl` nem `tailscale up/serve/funnel`. O único `rm` é `rm -f` em arquivos nomeados. Todo comando Docker passa por `dc` (projeto `koinon-hml` fixo) ou por filtro de rótulo/prefixo exato; `COMPOSE_*`/`DOCKER_HOST` no ambiente abortam.

## 4. Estratégia de build

| | A. Construir na VPS | B. Construir no GitHub Actions (imagens privadas por commit) |
|---|---|---|
| Carga nos 2 vCPU | alta por ~5 a 10 min (Next + `npm ci`); pico estimado de 1,5 a 2,5 GB; sem como limitar o `dockerd` de forma verificada | **nenhuma** |
| Custo | zero | zero se couber na cota gratuita do registro privado (GHCR) — **conferir condições atuais**; imagens ~0,3 a 0,5 GB |
| Pré-requisitos | nenhum novo | autorização para publicar imagens e alterar workflow; credencial de leitura do registro **na VPS** (novo segredo); a chave `anon` embutida impede imagem única (item 7) |
| Risco principal | competir com a produção | segredo novo na VPS e superfície de cadeia de suprimentos |

Recomendação: **B como alvo**, por ser a única que tira o build da VPS, mas **não implementada e não autorizada**. Para destravá-la é preciso uma decisão de projeto: tornar a imagem do `web` independente do ambiente, mantendo a chave `anon` real só em tempo de execução (por exemplo, o Caddy traduz uma chave pública fixa em `/rest/v1` e `/auth/v1` para o JWT `anon` real, como o Kong faz com as chaves `sb_publishable_*`). Essa tradução **não foi escrita nem testada**.
**Para a primeira execução (sem autorização de B): A, com salvaguardas já no `up.sh`**: pilha de homologação parada durante o build, mínimo de 3,5 GB livres e carga ≤ 1,0, vigia que cancela o build se a memória cair abaixo de 1,5 GB, backend antes do frontend, janela de baixo uso, `status.sh` à mão. Limitação: isto protege a memória, **não** reserva CPU; a produção pode ficar mais lenta durante o build. Se o operador preferir hard limits, a alternativa é compilar o Next num `docker run --cpus 1 --memory 1500m` descartável (cgroup comprovado) e empacotar o resultado, o que muda o Dockerfile e precisa de revisão própria.

## 5. Critérios ainda não comprovados

Nada abaixo foi executado: `docker compose config` e interpolação; pull/build das imagens; variáveis e healthchecks do GoTrue/PostgREST/Postgres; `read_only` com o Postgres do Supabase (por isso `db` não é read_only); handshake TLS interno e confiança da CA por Node e Flask; emissão de tokens ES256 pelo GoTrue com `GOTRUE_JWT_KEYS`; PostgREST aceitando JWKS misto (oct + EC); aplicação das 28 migrations no Postgres do Supabase como `postgres`; `seed-church.sql`; `create-users.mjs`; login com cookies e CSRF atrás do `tailscale serve`; consumo real de memória/CPU e impacto na produção; todo o roteiro humano.

## 6. Checklist da primeira execução real (fase 2, só com nova autorização)

1. Autorização explícita; inventário Docker completo (Portas, `0.0.0.0`); porta da borda escolhida e registrada; `/home/koinon/labs` lido (somente leitura).
2. Tailscale instalado por decisão própria; nó **sem** Funnel; `tailscale serve --bg --https=443 http://127.0.0.1:<porta>` (nunca `funnel`); origem `https://<host>.<tailnet>.ts.net` em `HML_APP_ORIGIN`.
3. Diretórios do operador com `install -d -m 700`; checkout limpo do commit integrado em `/opt/koinon-hml/app`; `hml.env` (600) a partir do exemplo.
4. Saúde da produção 200 antes; janela de baixo uso; `status.sh` e `down.sh` em um segundo terminal.
5. `preflight.sh --mode build`; `docker compose config` (conferir interpolação e que não há porta fora do loopback); `policy-check.py` sobre o `config --format json`.
6. Subir só `db` e conferir healthcheck e roles; depois `auth`; ajustar variáveis/healthchecks com os logs, **sem** relaxar a política.
7. Migrations: as 28 aplicadas; `to_regprocedure` das duas funções da remediação; `up.sh` completo.
8. `create-users.mjs`: login do gestor retorna token **ES256**; `GET {issuer}/.well-known/jwks.json` pelo Caddy interno retorna a chave EC.
9. Do contêiner `web`: `fetch('https://hml-supabase.internal/auth/v1/health')` sem erro de certificado; do `api`: `urlopen` do JWKS sem erro.
10. `status.sh --smoke` (borda 200, `/login` 200, Flask `ready`, nenhuma porta fora do loopback); `grep -r hml-supabase .next/static` vazio.
11. Login no computador via HTTPS da tailnet; conferir que o cookie de sessão persiste e que uma ação de servidor (ex.: cadastro de visitante) não é recusada por origem; conferir o X-Forwarded-For recebido para definir `HML_TRUSTED_PROXY_COUNT`.
12. Só então o celular e o roteiro humano (`local-homologation.md`, passos 1 a 19 e extras).
13. Depois de qualquer ação: produção 200 de novo; `down.sh` ao terminar. Nada disso afirma "homologado" antes da execução.
