# Koinon na VPS: arquitetura e operação

## Escopo e estado

Este documento prepara imagens e orquestração versionadas para homologação e operação controlada na VPS Hostinger. Os arquivos não fazem deploy, não alteram a VPS, não aplicam migrations e não ativam integrações. O Compose de desenvolvimento continua em `docker-compose.yml`.

O código atual é o estado avançado da branch Fase 03B; `main` ainda está no commit `ed99698`. As branches de Fases 01, 02, 03 e automações são ancestrais do estado atual usado nesta branch. Nenhum merge ou cherry-pick experimental foi feito. O frontend continua sendo Next.js UI/BFF; Flask oferece endpoints incrementais. Supabase Auth e RLS permanecem a autoridade de identidade, autorização e escopo de tenant. Celery executa tarefas assíncronas existentes; Redis é cache/resultado temporário e RabbitMQ é broker.

> A documentação do produto ainda adverte que esta versão não deve receber dados pessoais reais. Este trabalho containeriza o estado existente; não declara o produto, a retenção, os controles operacionais, as migrações ou a revisão LGPD aprovados para dados reais.

## Arquitetura

```mermaid
flowchart LR
  Internet -->|80/443| Caddy
  Caddy --> Frontend
  Frontend -->|BFF interno| API
  Frontend -->|TLS de saída| Supabase
  API -->|JWT/RLS e JWKS| Supabase
  API --> Redis
  API --> RabbitMQ
  API -->|saída autorizada| Gemini
  Worker --> RabbitMQ
  Worker --> Redis
  subgraph entrada[rede de entrada]
    Caddy
    Frontend
  end
  subgraph privado[redes privadas sem portas publicadas]
    API
    Worker
    Redis
    RabbitMQ
  end
```

- `ingress`: apenas Caddy e frontend.
- `frontend_api` (`internal: true`): frontend e API; permite BFF sem expor a API.
- `services` (`internal: true`): API, worker, Redis e RabbitMQ.
- `egress`: frontend e API, necessários para Supabase e chamadas externas já controladas pelo código. Worker não recebe saída externa porque as tarefas atuais não precisam dela.
- Nenhum serviço recebe o socket Docker. A API, Redis, AMQP e painel RabbitMQ não publicam portas. Caddy publica somente 80 e 443, com bind loopback na homologação inicial.

`BACKEND_API_BASE_URL=http://api:8000` é configurado no frontend no runtime. Redis e RabbitMQ têm volumes persistentes. Celery usa concorrência 1 e prefetch 1. Não há Celery Beat configurado: não existe agenda Celery atual a operar; o estado da Fase 04 não justifica duplicar seus agendamentos/workers existentes.

Limites máximos de memória definidos no Compose somam cerca de 3,1 GiB, mantendo margem para Ubuntu, Docker, buffers e picos. Limites de CPU são tetos, não reservas; em conjunto podem passar de 2 vCPU, e o kernel escalona o uso real nos dois cores.

## Imagens e compatibilidade

- Frontend: Node `22.22.0-bookworm-slim` (LTS), `npm ci` com `package-lock.json`, multi-stage, Next standalone condicionado a `KOINON_STANDALONE=true`, usuário `node`, healthcheck e cópia de `public`/`.next/static`.
- Vercel: `next.config.ts` só define `output: "standalone"` no build da imagem. O build normal do Next na Vercel mantém seu output padrão e suas configurações não foram alteradas.
- API/worker: compartilham `backend/Dockerfile`, Python `3.13.12-slim-bookworm`, execução não-root já existente e dependências pinadas. A imagem reduz logs de acesso HTTP para não registrar caminho/query de requisições; erros continuam no stdout/stderr.
- Imagens externas têm tags de versão específicas no Compose. Imagens próprias usam `koinon/frontend:<commit>` e `koinon/backend:<commit>`; atualizações das bases são revisão explícita deste arquivo, nunca `latest`.
- Apenas argumentos `NEXT_PUBLIC_*` chegam à etapa de build. São configuração pública intencionalmente incluída no JavaScript do cliente, nunca credenciais. Chaves privadas ficam em arquivos de runtime sob `/opt/koinon/config`.

Compose v5 normaliza `pids_limit` para `deploy.resources.limits.pids`; ao coexistir com o bloco de limites de CPU/memória sem o campo `pids`, versões da linha v5 podem rejeitar o serviço como conflito. O formato canônico `deploy.resources.limits.pids` é documentado no [Deploy Specification do Compose](https://docs.docker.com/reference/compose-file/deploy/), e este arquivo usa apenas esse campo. A falha é de normalização/validação do Compose; não indica problema no Docker Engine e não requer reinstalação.

## Requisitos na VPS

O perfil informado é adequado para o primeiro teste: Ubuntu 24.04, 2 vCPU, 8 GB RAM, 100 GB NVMe, 2 GiB swap, Docker Engine/Compose, UFW e portas 22/80/443. O acesso SSH permanece por chave e usuário `koinon`. Nesta VPS, Docker é executado com `sudo`; os scripts continuam rodando como `koinon` e elevam somente a CLI Docker. Não adicione `koinon` ao grupo `docker`, não altere o socket e não configure `NOPASSWD`.

No modo de homologação, o proxy só escuta em `127.0.0.1`. Não abra portas adicionais no UFW. A rede Docker `egress` usa NAT do Docker para conexões de saída, não uma porta publicada.

## Configuração inicial

Os exemplos sem segredos ficam em `deploy/env/`. Faça os arquivos reais apenas na VPS, fora do Git:

```bash
sudo install -d -o koinon -g koinon -m 700 /opt/koinon/config
sudo install -d -o koinon -g koinon -m 700 /opt/koinon/backups
sudo -u koinon install -m 600 /opt/koinon/app/deploy/env/production.env.example /opt/koinon/config/production.env
sudo -u koinon install -m 600 /opt/koinon/app/deploy/env/frontend.env.example /opt/koinon/config/frontend.env
sudo -u koinon install -m 600 /opt/koinon/app/deploy/env/api.env.example /opt/koinon/config/api.env
sudo -u koinon install -m 600 /opt/koinon/app/deploy/env/worker.env.example /opt/koinon/config/worker.env
```

Edite os quatro arquivos com um editor no servidor. Mantenha `KOINON_DOCKER_MODE=sudo`, `SITE_ADDRESS=localhost`, `CADDY_BIND_IP=127.0.0.1`, `KOINON_CORS_ALLOWED_ORIGINS=https://localhost:8443` e todas as flags exatamente `false` no primeiro ciclo. `auto` usa Docker diretamente quando autorizado e recorre a sudo caso contrário; `direct` exige acesso direto; `sudo` eleva apenas a CLI Docker. Use a URL e publishable key públicas corretas do Supabase em `production.env` e repita os valores `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_JWT_ISSUER` em `api.env`. Nunca configure `service_role`.

Gere senhas distintas para Redis e RabbitMQ sem imprimi-las no terminal:

```bash
sudo -u koinon python3 - <<'PY'
from pathlib import Path
import secrets
path = Path('/opt/koinon/config/production.env')
lines = path.read_text().splitlines()
values = {'REDIS_PASSWORD': secrets.token_hex(32), 'RABBITMQ_DEFAULT_PASS': secrets.token_hex(32)}
for key in values:
    if not any(line.startswith(f'{key}=') for line in lines):
        raise SystemExit(f'Missing {key} in production.env')
updated = []
for line in lines:
    key = next((key for key in values if line.startswith(f'{key}=')), None)
    updated.append(f'{key}={values[key]}' if key else line)
path.write_text('\n'.join(updated) + '\n')
path.chmod(0o600)
PY
```

O comando troca somente os dois valores marcadores e não imprime senhas. Verifique que os demais arquivos reais também têm modo `600`; `check-config.sh` valida presença/permissão sem imprimir valores.

Conceda ao usuário `koinon` propriedade de `/opt/koinon/app`, faça checkout da revisão publicada nesta branch e confirme uma árvore Git limpa. O deploy key é somente leitura. Não faça `git pull` ou build automático em produção sem uma revisão de release.

## Variáveis de ambiente

Os modelos completos estão em `deploy/env/*.example`; mantenha os reais em `/opt/koinon/config` com modo `600`.

| Arquivo | Escopo e variáveis | Observações |
| --- | --- | --- |
| `production.env` | `KOINON_DOCKER_MODE`, `KOINON_CONFIG_DIR`, `KOINON_VERSION`, `SITE_ADDRESS`, `CADDY_BIND_IP`, `KOINON_CORS_ALLOWED_ORIGINS`, `REDIS_PASSWORD`, `RABBITMQ_DEFAULT_USER`, `RABBITMQ_DEFAULT_PASS`, `RABBITMQ_DEFAULT_VHOST`; `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_FIREBASE_*` | Compose e argumentos públicos de build. `KOINON_DOCKER_MODE` deve ser exatamente `auto`, `direct` ou `sudo`; `KOINON_VERSION` é sobrescrito pelos scripts com o commit Git. Firebase deve ficar `false`. Publishable key não é segredo nem substitui RLS. |
| `frontend.env` | `FIREBASE_AUTH_ENABLED`, `KOINON_VISITORS_READ_ENABLED`, `KOINON_AI_CONNECT_ENABLED`, `KOINON_AI_MEMORY_SECRET`, `WHATSAPP_*` | Segredos de runtime do BFF/webhook. Flags experimentais, Firebase e WhatsApp começam desligadas. Segredo de memória só é exigido após migration e release aprovados. |
| `api.env` | `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_JWT_ISSUER`, `SUPABASE_JWT_AUDIENCE`, `KOINON_CORS_ALLOWED_ORIGINS` (via Compose), `LOG_LEVEL`, `REDIS_URL`/broker/result (via Compose), `KOINON_VISITORS_READ_ENABLED`, `KOINON_AI_CONNECT_ENABLED`, `KOINON_AI_TELEMETRY_SECRET`, `KOINON_AI_PRICE_TABLE_JSON`, `FIREBASE_*`, `GEMINI_*`, `KOINON_GEMINI_*` | O URL/publishable key e issuer habilitam a validação Supabase no Flask. JWT do usuário continua sujeito à RLS. Gemini real, Firebase e flags de Connect permanecem `false`. Chaves/tabela de preço vazias quando inativas. |
| `worker.env` | `KOINON_ENV`, `LOG_LEVEL`, URLs Redis/RabbitMQ (via Compose) | CORS vem de `production.env` e o Compose encaminha o mesmo valor ao API e ao Worker; não duplique `KOINON_CORS_ALLOWED_ORIGINS` neste arquivo. Sem Beat e sem integração externa nesta configuração. |

**Obrigatórias:** os dois URLs Supabase, publishable keys pública e server-side, issuer/audience, CORS de origem explícita HTTPS, senha Redis, usuário/senha/vhost RabbitMQ e revisão Git resolvida pelos scripts. **Opcionais:** Firebase, Gemini, WhatsApp e flags experimentais; mantenha-os desligados. **Variáveis públicas:** somente `NEXT_PUBLIC_*`, compiladas na imagem. **Build:** essas variáveis públicas. **Runtime privado:** todos os segredos e configurações server-only. `BACKEND_API_BASE_URL` é definido internamente como `http://api:8000`.

`Settings.from_environment()` ainda agrupa configurações HTTP e Celery e é importado pelo módulo Celery; por isso hoje o Worker também precisa da origem CORS no ambiente. Uma separação entre configurações HTTP e Celery é uma melhoria futura apropriada, mas foi adiada para evitar refatoração de bootstrap nesta correção operacional.

Não há `DATABASE_URL` para conexão direta nem `service_role`. O acesso a dados permanece pelo Supabase Auth/PostgREST e RLS. Em relação a `origin/main`, a branch altera `20261204184811_koinon_flow_commercial_automations.sql` e acrescenta `20261205130000_connect_ai_memory.sql` e `20261205160000_ai_usage_telemetry.sql`; `20261203200805_connect_whatsapp_cloud.sql` já existe na base atual. Não consultamos o histórico remoto aplicado. Antes de qualquer ativação, compare todo o diretório de migrations com o histórico do Supabase de homologação/produção, aprove mudanças separadamente e configure as chaves conforme ADRs 0011/0012 e Fase 04. Nenhum script desta infraestrutura executa migrations, seed ou alteração de banco.

## Homologação por túnel SSH

Depois de configurar os arquivos e fazer uma revisão local da imagem, execute no servidor como `koinon` (não prefixe os scripts com `sudo`; o executor centralizado cuida apenas da CLI Docker):

```bash
cd /opt/koinon/app
grep '^KOINON_DOCKER_MODE=' /opt/koinon/config/production.env
./scripts/deploy/check-prerequisites.sh
./scripts/deploy/check-config.sh
./scripts/deploy/build.sh
./scripts/deploy/start.sh
./scripts/deploy/check-health.sh
./scripts/deploy/smoke-test.sh
./scripts/deploy/check-network-isolation.sh
./scripts/deploy/check-external-connectivity.sh
./scripts/deploy/status.sh
```

O comando Compose equivalente para depuração manual, com caminhos absolutos, é:

```bash
sudo -v
sudo env KOINON_VERSION="$(git rev-parse --short=12 HEAD)" \
  KOINON_CONFIG_DIR=/opt/koinon/config \
  docker compose \
    --project-directory /opt/koinon/app \
    --env-file /opt/koinon/config/production.env \
    -f /opt/koinon/app/docker-compose.production.yml \
    config --quiet
```

Os scripts encaminham explicitamente `KOINON_VERSION` e `KOINON_CONFIG_DIR` ao processo elevado, sem copiar indiscriminadamente o ambiente do operador. O sudo pode solicitar autenticação; falha de autenticação interrompe a operação com mensagem clara.

O teste de saída faz apenas GET de JWKS público, HEAD no host Supabase e GET ao diretório ACME de staging; não transmite contas, dados ou solicita certificado. O modo loopback usa certificado local Caddy para `localhost`. De uma estação cliente, faça túnel SSH para a porta remota 443 e abra HTTPS local:

```bash
ssh -N -L 8443:127.0.0.1:443 koinon@IP_DA_VPS
```

Acesse `https://localhost:8443`. Caddy apresenta o certificado local para `localhost`; um aviso de confiança local é esperado até que a estação confie nessa CA. Mantenha HTTPS e cookies seguros habilitados, não use HTTP como workaround. Encerre o túnel com `Ctrl+C`. Os containers seguem acessíveis apenas pelo loopback da VPS.

A validação de autenticação/autorização deve usar contas e organizações sintéticas num Supabase isolado de homologação, com migrations do ambiente de teste aplicadas por procedimento separado. Nunca aponte esses testes ao projeto de produção.

## Configuração futura de domínio e HTTPS

1. Registre o domínio e aponte o DNS A para o IPv4 da VPS; configure AAAA somente se o IPv6/UFW estiver validado.
2. Em `production.env`, defina `SITE_ADDRESS=app.seudominio`, `CADDY_BIND_IP=0.0.0.0` e `KOINON_CORS_ALLOWED_ORIGINS=https://app.seudominio`.
3. Confirme que 80/443 chegam ao Caddy, que não há proxy/CDN interrompendo ACME ou streaming e que Supabase Redirect URLs incluem o hostname revisado.
4. Execute `check-config.sh`, reconstrua/reinicie em uma janela controlada e verifique HTTPS e redirecionamento HTTP.
5. Caddy solicita e renova certificados automaticamente e os persiste em `caddy-data`. HSTS é emitido em HTTPS de domínio, nunca na homologação por `localhost`. Não adicione `service_role`, não altere cookie Secure e não habilite flags como parte da mudança de domínio.

## Atualização e rollback

Atualizações não são automáticas. Revise a branch/commit, faça fetch manual usando a deploy key e execute a atualização apontando a um commit já buscado:

```bash
git fetch origin codex/koinon-vps-production
./scripts/deploy/update.sh <commit-revisado>
```

O script exige árvore limpa, grava o commit anterior em `/opt/koinon/config/deploy-history/previous-commit`, compila imagens com tags `<commit>`, espera os seis healthchecks e roda smoke tests. Se falhar, restaura o commit/imagens anteriores sem apagar volumes. Rollback manual:

```bash
./scripts/deploy/rollback.sh
./scripts/deploy/rollback.sh <commit-com-imagem-local>
```

O rollback de imagem não reverte migrations de banco. Nenhum comando de rotina remove volumes ou roda `docker system prune`. Não use `docker compose down -v`.

## Monitoramento e logs

- Estado: `./scripts/deploy/status.sh` e `./scripts/deploy/check-health.sh`.
- Logs limitados: `./scripts/deploy/logs.sh [frontend|api|worker|redis|rabbitmq|caddy]`.
- A rotação Docker já configurada na VPS deve limitar arquivos e retenção. Não habilite logs de payload/request/Authorization. IDs de organização, contatos, mensagens e logs de pastorais são dados sensíveis.
- Redis readiness/worker, RabbitMQ, API e frontend têm healthchecks. RabbitMQ mantém `pids=128`; esse limite de cgroup conta threads Erlang e processos, então confira `PIDS` com `sudo docker stats --no-stream` após inicializar e durante carga de homologação. Esta entrega não instala monitoramento ou alertas externos.
- RabbitMQ management permanece na imagem, mas sua UI não é publicada nem acessível pela rede de entrada.

Redis tem `maxmemory=256mb` sob limite de 384 MiB e política `volatile-lru`. Chaves da cache da aplicação têm TTL de 60 segundos; resultados Celery expiram em 24 horas (`result_expires=86400`). Redis continua sendo armazenamento temporário: sob pressão, resultados com TTL também podem ser removidos antes da expiração. Mensagens/filas duráveis permanecem no RabbitMQ. A política `volatile-lru` preserva chaves sem expiração; novas escritas sem TTL podem falhar por OOM quando o limite for atingido, portanto mantenha todas as gravações Redis com expiração.

Redis (UID/GID `999:1000`) e RabbitMQ (`100:101`) são iniciados diretamente como as contas não-root das imagens. Isso é necessário porque os entrypoints oficiais tentam trocar de root para esses usuários, operação que `cap_drop: ALL` impede; usar `user` explícito mantém a remoção total de capabilities sem conceder `SETUID/SETGID`. Os diretórios de dados são named volumes em `/data` e `/var/lib/rabbitmq`; o Docker inicializa volumes vazios com a propriedade dos diretórios correspondentes na imagem. O filesystem raiz é somente leitura e `/tmp` é tmpfs gravável; dados Redis, filas RabbitMQ e estado Caddy ficam nos volumes. Confirme ownership e escrita dos volumes no primeiro smoke test da VPS, pois validação sem daemon não exercita montagem/copy-up. Healthchecks consultam os serviços localmente: Redis autenticado, RabbitMQ `diagnostics ping`, API readiness, frontend HTTP local, worker `celery inspect ping` e Caddy endpoint admin.

## Backups e persistência

Volumes persistidos: `koinon_redis-data` (AOF/cache), `koinon_rabbitmq-data` (filas), `koinon_caddy-data` (certificados/ACME), `koinon_caddy-config`; `koinon_next-cache` é descartável. Em janela de manutenção, pare os serviços consumidores/escritores antes de arquivar cada volume e retome-os depois. Para o volume RabbitMQ:

```bash
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
./scripts/deploy/stop.sh api worker rabbitmq
sudo docker run --rm --network none -v koinon_rabbitmq-data:/source:ro -v /opt/koinon/backups:/backup alpine:3.22 tar -C /source -czf "/backup/rabbitmq-$stamp.tar.gz" .
gpg --symmetric --cipher-algo AES256 --output "/opt/koinon/backups/rabbitmq-$stamp.tar.gz.gpg" "/opt/koinon/backups/rabbitmq-$stamp.tar.gz"
rm "/opt/koinon/backups/rabbitmq-$stamp.tar.gz"
./scripts/deploy/start.sh
```

O exemplo requer `gpg` instalado; informe a senha no prompt, armazene-a separadamente e transfira apenas o `.gpg` para a cópia externa. Se alguma etapa falhar, retome os serviços manualmente antes de sair da janela. Repita para os volumes que precisar preservar, parando os serviços que escrevem neles. Faça restore somente em volumes isolados e com imagens compatíveis. Não remova volume durante rollback. Redis não substitui o banco nem backup de banco.

Antes de dados reais, defina retenção/rotação dos backups, chaves de cifra, destino independente e restauração Supabase. Esta branch não configura backup automatizado e não altera o plano contratado/backup Supabase. Tarefas futuras não devem colocar conteúdo pessoal ou religioso em filas/logs sem revisar minimização, retenção e autorização.

## Atualização da VPS

A manutenção do Ubuntu e atualizações automáticas continuam responsabilidade do operador. Antes de uma janela: confirmar backup, espaço em disco, saúde dos volumes e compatibilidade Engine/Compose; atualizar o sistema conforme política vigente da Hostinger; reiniciar somente quando necessário; executar `check-prerequisites.sh`, `check-health.sh`, `smoke-test.sh` e `check-network-isolation.sh`. Não atualizar tags/imagens sem commit de revisão correspondente.

## Troubleshooting

- **Compose rejeita env:** confirme quatro arquivos em `/opt/koinon/config`, modo `600`, `KOINON_DOCKER_MODE=sudo`, variáveis obrigatórias e flags exatamente `false` com `check-config.sh`. Limites de processos são declarados somente em `deploy.resources.limits.pids`, compatível com o Compose v5.
- **Worker falha ao importar Settings por CORS:** verifique `KOINON_CORS_ALLOWED_ORIGINS` em `production.env`; o Compose encaminha esse valor ao Worker e à API. Não é necessário alterar `worker.env`.
- **Next não compila:** confirme publishable key e URL corretas, npm lockfile, memória disponível e saúde do build. Não passe segredos como `--build-arg`.
- **API não pronta:** examine `logs.sh api`; valide Redis/RabbitMQ e `SUPABASE_URL`/issuer. Não publique a porta 8000.
- **Certificado não sai:** verifique DNS, portas 80/443, relógio do host, hostname e saída de rede; logs Caddy podem dar motivo sem precisar abrir painéis internos.
- **Cookies/sessão em homologação:** use `https://localhost:8443` no túnel, confirme URL de redirect no Supabase e não desabilite Secure.
- **Rollback indisponível:** imagem anterior precisa permanecer local; execute o rollback antes de limpar imagens. Volumes devem permanecer anexados.
- **Rede/portas:** execute `check-network-isolation.sh`; somente Caddy pode ter host ports, e no início devem apontar a 127.0.0.1.

## Evidências e limites de validação

### Homologação de infraestrutura na VPS

Segundo as evidências fornecidas da VPS Hostinger, Docker Compose v5.8.1 validou a configuração; as imagens frontend/backend foram construídas em aproximadamente 114 segundos e o scanner de credenciais passou. Os seis serviços reportaram `healthy`; foram aprovados os smoke checks de comunicação frontend/API, Redis, RabbitMQ e Celery, com o Worker conectado ao RabbitMQ e em estado `ready`. A segmentação de rede foi aprovada: somente Caddy publicou 80/443, ambos no loopback. A conectividade externa também passou.

Esses resultados são evidências de infraestrutura, inicialização e conectividade entre serviços. Não equivalem a homologação funcional completa do produto: não registram jornadas de usuário, comportamento de negócio, isolamento funcional de tenant/RLS nem fluxos de integrações. Firebase, Gemini e WhatsApp continuam fora do escopo e desativados.

As evidências acima foram fornecidas pelo operador para a homologação VPS concluída antes desta correção definitiva. Esta alteração não foi aplicada na VPS; valide `docker compose config --quiet` com o commit atualizado antes de novo build/homologação.

### Validações locais e limites

Os scripts de configuração, build, varredura de segredos de imagem, health, status, logs, atualização e rollback estão versionados em `scripts/deploy/`. As validações locais de Bash/mocks, testes frontend/backend, lint e typecheck passaram; o build standalone Next também passou. O build padrão local compilou e passou TypeScript, mas não concluiu a geração de páginas por falta de espaço em disco. O ambiente local não dispõe de Docker CLI/Engine; por isso, as validações Docker desta entrega são representadas pelas evidências de homologação VPS acima, fornecidas pelo operador. Não foram usados Supabase remoto, migrations remotas, seeds, dados reais ou Vercel nesta fase.
