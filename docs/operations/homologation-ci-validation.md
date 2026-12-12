# Homologação AUD-02 · Fase 1B · validação real da infraestrutura no CI

Data: 2026-12-10. Escopo: provar a infraestrutura `koinon-hml` (Compose, banco, Auth, TLS, app, segurança) num runner descartável do GitHub Actions, **sem tocar na VPS**. As fases 2 e 3 **não** foram iniciadas.

## 1. Identificação

| Item | Valor |
|---|---|
| Branch de trabalho (local, **nunca publicada**) | `homologation/aud-02-integration` (contém IP, host e fingerprint da VPS no histórico) |
| Branch publicada só para o CI | `homologation/aud-02-integration-ci` (mesmo conteúdo, histórico reescrito sem dados da VPS; cada correção é aplicada nas duas com cherry-pick) |
| Commits preservados | `167b372` (remediação do Codex), `a1396bb` (fase 1), `8bb5434` (revisão) — intactos na branch local |
| Workflow | `.github/workflows/homologation-validation.yml` (dedicado; os 4 jobs do `ci.yml` não foram alterados; nenhum workflow de deploy) |
| Run de referência | **verde**: https://github.com/FelipeAlves4/koinon/actions/runs/48649397782 (commit `34d121e` na branch `-ci`, equivalente a `910c794` na branch local); 71 verificações aprovadas, 0 reprovadas, sonda de Auth "tudo comprovado", Playwright 9/9, job de 4 min 39 s |
| Cota do Actions | repositório público: minutos ilimitados nos runners padrão. Foram 23 execuções do workflow nesta fase, cada uma com 5 a 7 min; ciclos foram usados só para remover impedimentos reais. |

Publicação: o repositório é público. Por decisão do responsável, o GitHub recebeu **somente** a branch sanitizada. Antes de cada push, revisei o diff: sem segredos, sem `.env` reais, sem dados pessoais. As contas são sintéticas `@koinon.invalid` e as credenciais são geradas no próprio runner pelo `init.sh` real.

## 2. O que o workflow executa

Runner `ubuntu-latest` descartável (4 vCPU, 16 GB, ~87 GB livres, Docker 29.4.2, Compose v5.1.3). Usa os scripts **reais** de `deploy/homologation/`; os auxiliares de CI ficam em `deploy/homologation/ci/` e só rodam com `GITHUB_ACTIONS=true`.

1. Preparação do host: `/opt/koinon-hml/{config,state}` e `app → workspace`. Uma CA descartável e a origem `https://hml-ci.tailnet.test:8443` simulam o `tailscale serve`; o `hml.env` traz só campos de operador.
2. `init.sh` real gera credenciais sintéticas (senha do banco, par ES256, chave HS256 legada, anon/service_role, senha E2E).
3. Verificação estática, `docker compose config`, `policy-check.py` e `policy-selftest.py` (32 mutações perigosas, todas reprovadas).
4. Build cronometrado das imagens backend e frontend (com amostras de memória, disco e carga).
5. Subida incremental: PostgreSQL → GoTrue → `up.sh` real (migrations, contas, seed, PostgREST, borda, exportação da CA pública, API, web, smoke).
6. Provas de banco, de Auth/TLS, de segurança e de UI (Playwright pela borda HTTPS simulada, com verificação TLS ligada).
7. Coleta de evidências, `down.sh --purge --images` real (sempre, inclusive em falha) e prova de que nada do projeto restou.
8. Sanitização das evidências: segredos e JWTs são removidos, e o job falha se algum restar. Depois vêm o upload e o gate final (qualquer prova reprovada reprova a run).

## 3. Serviços efetivamente iniciados

`db` (supabase/postgres 17.11.0.018), `auth` (gotrue v2.197.0), `rest` (postgrest v16.5), `edge` (caddy 2.11.9-alpine), `api` (Flask/gunicorn), `web` (Next 16, imagem de produção). Os utilitários de uso único (perfil `tools`) foram `pki-export` e `tools`. Todos ficaram saudáveis no `up.sh`; o PostgREST é aferido por sonda HTTP real (seção 9).

## 4. Banco de dados

- Init do PostgreSQL saudável. Os papéis `anon`, `authenticated`, `service_role`, `authenticator`, `supabase_auth_admin` e `supabase_admin` existem; `authenticator` e `supabase_auth_admin` entram com a senha gerada; `app.settings.jwt_secret` está definido.
- **28/28 migrations** do repositório aplicadas, incluindo `20261216120000_pre_launch_remediation_01.sql`. As funções `enroll_care_journey_result` e `save_person_checked` existem.
- Seed integral registrado (`seed:base`, `seed:church`):
  - Alfa: 38 pessoas (24 membros, 11 visitantes, 3 arquivados).
  - Beta: 13 pessoas.
  - 3 congregações, 8 jornadas legadas, 17 tarefas e 11 registros de histórico.
  - Exatamente 4 contas, todas `@koinon.invalid`.
- Emissor do Auth de homologação registrado em `koinon_private.identity_issuers` pelo `up.sh`.
- Privilégio mínimo:
  - `koinon_center_local` não é superusuário, não tem bypass de RLS e não lê `auth.users` nem altera `people` diretamente.
  - `anon` e `authenticated` não têm login nem bypass.
  - RLS está ligada em `people`, `journeys` e `care_tasks`.
- Isolamento por RLS (SQL com `set local role authenticated` e claims com emissor):
  - o colaborador da Alfa vê 0 pessoas da Beta;
  - o gestor da Beta vê 0 pessoas da Alfa e 13 da Beta.
- 11 suítes SQL do projeto aprovadas: `auth_01a_identity`, `auth_01b1_identity`, `auth_01b2_identity`, `auth_01b3_session`, `care_journey_builder`, `care_journey_step_options`, `pre_launch_remediation`, `forms_signup_links`, `whatsapp_messaging`, `whatsapp_channels` e `whatsapp_communication_center`. O emissor do CLI local entra só durante as suítes e é removido depois (comprovado).
- Nenhum banco remoto foi acessado.

## 5. Autenticação e TLS

Sonda executada **dentro** do contêiner `web` (rede interna, CA verificada):

- Login dos gestores Alfa e Beta (200); senha errada recusada (400).
- Token ES256 com `kid`, `iss = https://hml-supabase.internal/auth/v1`, `aud`/`role` `authenticated` e expiração de 3600 s.
- JWKS:
  - acessível pelo Caddy interno;
  - só chaves EC P-256 públicas (sem `d`, sem `oct`);
  - o `kid` do token está no JWKS;
  - a assinatura confere e um token adulterado não confere.
- PostgREST:
  - aceita o JWT ES256;
  - o gestor Beta vê só a Beta;
  - o gestor Alfa vê exatamente as duas organizações dos seus vínculos;
  - recusa a anon sozinha (401) e o token adulterado (401).
- Flask:
  - aceita o gestor Alfa na Alfa;
  - recusa o gestor Beta na Alfa;
  - recusa requisição sem token, token adulterado e texto que não é JWT.
- Logout no Auth (204); depois dele o refresh token é recusado.
- Node do `web` e Flask confiam na CA interna do Caddy. **Controles negativos:** sem a CA, o Node recusa (`UNABLE_TO_GET_ISSUER_CERT_LOCALLY`) e o Flask recusa (`CERTIFICATE_VERIFY_FAILED`). Nenhuma verificação TLS foi desligada; não há `NODE_TLS_REJECT_UNAUTHORIZED=0` nem equivalente.
- Borda HTTPS simulada (proxy Node que termina TLS e acrescenta `X-Forwarded-*`):
  - `/login` responde 200 com certificado verificado e os cabeçalhos de segurança (`x-frame-options DENY`, `nosniff`, `referrer-policy`, `permissions-policy`, `x-robots-tag noindex`);
  - `/area` sem sessão devolve 307 para `/login?next=%2Farea`;
  - sem a CA, a conexão é recusada.
- O navegador não fala com o Supabase: `.next/static` tem 0 arquivos citando `hml-supabase` ou a chave anon.

## 6. Testes funcionais (Playwright, Chromium, TLS verificado)

Reaproveitados `tests/communication-center.spec.ts` e `tests/px05-journeys-persisted.spec.ts` (origem por `E2E_ORIGIN`), mais `tests/homologation/hml-flows.spec.ts`. **9/9 aprovados** (45 s na run de referência):

| Fluxo | Resultado |
|---|---|
| Borda HTTPS: `/login`, cabeçalhos, redirecionamento sem sessão | aprovado |
| Login do gestor, cookies de sessão, Visão geral | aprovado |
| Cadastro de visitante, contato duplicado, confirmação de contato compartilhado, Perfil, persistência após recarregar | aprovado |
| Isolamento: gestor Beta não alcança pessoa da Alfa | aprovado |
| Logout encerra a sessão e as rotas voltam ao login | aprovado |
| Central de Comunicação com Mock: criar, parear, enviar, recibo, recarregar, desconectar, isolar | aprovado |
| PX 05 (celular): publicar jornada, inserir pessoa, escolher etapa, mudar de etapa, recarregar | aprovado |
| PX 05 (desktop): quadro por colunas com os mesmos dados | aprovado |
| PX 05: outra organização não vê a jornada nem a pessoa | aprovado |

A inscrição idempotente em jornada é coberta pela suíte SQL `pre_launch_remediation` (mesma chave de requisição não duplica). A UI cobre a inscrição e a mudança de etapa.

## 7. Segurança da infraestrutura (comprovado em execução)

- Todos os contêineres pertencem ao projeto `koinon-hml`. Os volumes são exclusivos com prefixo do projeto: `db-data`, `edge-config`, `edge-data`, `next-cache` e `pki-public`.
- Redes `data` e `core` com `internal: true`; só `ingress` tem rota externa.
- Única porta publicada: a borda em `127.0.0.1:18080`. A borda recusa conexões pelo endereço não-loopback do host.
- Nenhum contêiner privilegiado e nenhum socket do Docker montado.
- Limites de CPU, memória e pids em todos.
- `read_only`, `cap_drop ALL` e `no-new-privileges` em todos menos o Postgres do Supabase (exceção documentada). `web` e `api` rodam sem root.
- `web`, `api` e `db` sem saída para a internet (DNS e rotas bloqueados).
- WhatsApp só em Mock. A `api` não tem variáveis de provedores reais (Evolution, Meta, Gemini, Redis, RabbitMQ).
- A chave privada da CA interna não chega ao app: `web` e `api` montam só `pki-public` (o `root.crt` exportado), nunca o volume de dados do Caddy.
- Depois do `down.sh --purge --images` real, nada do projeto restou (contêineres, redes, volumes, imagens).

## 8. Consumo de recursos observado (runner de 4 vCPU / 16 GB)

| Etapa | Duração | Memória disponível mínima | Carga 1 min máx. |
|---|---|---|---|
| Build backend | 24–41 s | 14,8 GB | 1,2 |
| Build frontend | 70–106 s | 13,0 GB | 2,2 |
| PostgreSQL | 19–22 s | 14,6 GB | 2,5 |
| GoTrue | 7–8 s | 14,6 GB | 2,9 |
| `up.sh` (migrations, seed, resto da pilha) | 35–42 s | 14,3 GB | 2,7 |
| Testes de UI | 45–74 s | 13,5 GB | 4,1 |

- Pico por contêiner durante a UI: db 132 MiB (de 512), api 160 MiB (de 512), web 98 MiB (de 512), rest 29 MiB (de 128), edge 22 MiB (de 96) e auth 15 MiB (de 192). A soma fica abaixo de 0,5 GB.
- Imagens: frontend 404 MB, backend 530 MB. O total local com as imagens Supabase é de cerca de 8,1 GB, mais 4,1 GB de cache de build.
- O job inteiro: 4 min 39 s (run de referência) a cerca de 6,5 min.
- Faixas acima: runs `48645820279`, `48648043422` e `48649397782`. Picos por contêiner: run `48648043422`.

## 9. Problemas encontrados e corrigidos

Todos eram incompatibilidades reais, comprovadas em execução. Nenhuma política foi relaxada.

1. Scripts `.sh` sem bit executável no git → `init.sh` "Permission denied". **Corrigido** (modo 100755).
2. `policy-check.py` reprovava os nomes renderizados (`koinon-hml_<rede>`) → **corrigido**: aceita só o nome exatamente igual a `koinon-hml_<chave>`.
3. `db/roles.sql` alterava `supabase_functions_admin`, que não existe na imagem fixada → init abortava (exit 3). **Corrigido** (só `authenticator` e `supabase_auth_admin`).
4. `preflight.sh` dava falso positivo de credencial nos comentários do exemplo → **corrigido** (ignora linhas de comentário).
5. GoTrue com `GOTRUE_JWT_KEYS` recusava o `service_role` HS256 ("signing method HS256 is invalid"), e a criação das contas dava 403 → **corrigido**: o segredo legado entra no conjunto como chave `oct` só de verificação. O JWKS público segue só com EC.
6. O healthcheck `postgrest --ready` ficava "unhealthy" com a API funcionando → **trocado** por sonda HTTP real no `up.sh` (`/rest/v1/` com anon, a partir do `web`, pela CA interna).
7. A CA do Caddy fica em diretório 0700 de root: o Node e o Python sem root não liam o `root.crt` (e o volume expunha a chave privada da CA ao app) → **corrigido** com o serviço de uso único `pki-export`, que copia só o certificado público para o volume `pki-public` (somente leitura no app).
8. O emissor do Auth de homologação não estava em `identity_issuers` → **corrigido** no `up.sh` (registro explícito, só desse emissor). Sem isso, todo usuário ficaria sem acesso.
9. **GoTrue emitia tokens sem `iss`**, porque `GOTRUE_JWT_ISSUER` não estava definido. O banco e o Flask não reconheciam ninguém; na UI aparecia "Acesso pendente" e o Flask respondia 401. **Corrigido** em `compose.yaml`. Isso também corrige a premissa do documento de revisão anterior, de que o `iss` viria de `API_EXTERNAL_URL`.
10. Falhas do harness de CI: checagens com `[[` passadas a uma função, um pipeline que escondia o código de saída da sonda, a expectativa de RLS ignorando o vínculo duplo do gestor Alfa no seed e a mensagem de erro do bash tratada como sucesso. **Corrigidas**; nenhuma afetava a infraestrutura.

## 10. Limitações e o que não pode ser comprovado no CI

Depende do Tailscale e da VPS, portanto **não comprovado**:

- comportamento real do `tailscale serve` (Host preservado, `X-Forwarded-For` acrescentado ou não; daí `KOINON_TRUSTED_PROXY_COUNT=1` precisar de confirmação);
- certificado MagicDNS;
- Funnel desligado de fato;
- ACL da tailnet;
- latência pela tailnet.

Também não comprovado:

- convivência com os serviços existentes da VPS (portas, memória, disco, carga);
- regras efetivas de Docker, UFW e IPv6 do host;
- build na própria VPS (CPU e memória dela);
- persistência entre reinícios do host;
- backup e restauração do volume `db-data`;
- limite de taxa por processo sem Redis;
- comportamento em navegadores além do Chromium.

## 11. Estratégia de build e distribuição de imagens

- O build é rápido e leve num runner de 4 vCPU / 16 GB: entre 1,5 e 2,5 min para as duas imagens, com pico de cerca de 3 GB de memória consumida.
- **Estratégia A (build na VPS, adotada para a fase 2):** funciona com as guardas de carga, memória e disco já presentes no `up.sh`; o custo depende do que a VPS estiver rodando.
- **Estratégia B (futura): build no GitHub Actions com imagem privada versionada no GHCR, por commit.**
  - O bloqueio é a chave anon e as URLs do Supabase, embutidas em tempo de build no **bundle do servidor**: 7 arquivos em `.next/server` e nenhum em `.next/static`.
  - A anon deriva do segredo de cada ambiente, então a imagem do `web` hoje é específica do ambiente. URL e CA são constantes, mas a anon não é.
  - Opções:
    - (a) build por ambiente com o segredo injetado só no CI, o que exige guardar a anon como segredo do Actions;
    - (b) uma chave pública fixa de placeholder que a borda Caddy traduz para a anon real, como o Kong faz (não implementado nem testado);
    - (c) ler a chave em tempo de execução, o que exige mudança no app.
  - Nada foi publicado em registro e nenhuma credencial de registro foi criada.

## 12. Inventário da VPS (somente planejamento; nada foi acessado)

Antes da fase 2, em leitura apenas:

1. Identificar as dependências dos labs antigos: o que usa cada contêiner, cada volume e cada porta.
2. Investigar quem escuta 54321, 54322 e 54324: provável Supabase CLI antigo; confirmar se está exposto além do loopback.
3. Conferir as regras efetivas: `iptables`/`nft` geradas pelo Docker, `ufw status verbose` e IPv6 (o Docker pode publicar em `::` à revelia do UFW).
4. Avaliar `127.0.0.1:19080` como porta da borda: livre, só loopback e fora das faixas usadas.
5. Preparar a consolidação dos labs com uma lista do que parar, com aprovação explícita. Nada será parado ou removido sem autorização.

## 13. Critérios comprovados × não comprovados

| Critério | Situação |
|---|---|
| Compose válido, política e autoteste | comprovado |
| Build das imagens e consumo de recursos | comprovado (runner; VPS não) |
| PostgreSQL, papéis, privilégio mínimo, healthchecks | comprovado |
| Migrations integrais, incluindo a remediação do Codex | comprovado |
| Seed integral, contas sintéticas, isolamento por organização (SQL, API e UI) | comprovado |
| GoTrue ES256, JWKS, PostgREST, Flask com JWKS | comprovado |
| Confiança na CA interna (Node e Flask), com controles negativos | comprovado |
| Login, logout, cookies, CSRF same-origin, Next↔Flask↔Supabase | comprovado (via borda HTTPS simulada) |
| Fluxos funcionais do gestor, jornadas, Mock de comunicação | comprovado (9/9) |
| Redes internas, porta só em loopback, sem socket, limites, read_only, sem egress | comprovado |
| Teardown completo | comprovado |
| `tailscale serve` real, MagicDNS, Funnel, ACL | não comprovável no CI |
| Convivência com a VPS, firewall efetivo, build na VPS | não comprovado (fase 2) |

## 14. Decisão

**GO para a fase 2, condicionado.** A fase 2 não começa automaticamente.

A infraestrutura `koinon-hml` está comprovada em execução, de ponta a ponta, num host descartável: subida, banco, Auth/TLS, app, fluxos do gestor, isolamento, segurança e teardown. O que resta depende da VPS e do Tailscale e só pode ser provado lá.

Condições para iniciar a fase 2:

1. Autorização explícita do responsável para essa ação.
2. Começar pelo inventário **somente leitura** da seção 12 (labs, portas 54321/54322/54324, Docker/UFW/IPv6, porta 19080). Qualquer parada ou alteração de serviço existente exige nova autorização.
3. Usar exatamente os scripts validados aqui (`preflight.sh`, `init.sh`, `up.sh`, `status.sh`, `down.sh`), sem Funnel e só com `tailscale serve`.
4. Na VPS, confirmar os itens não comprovados da seção 10, a começar pelo comportamento real de `X-Forwarded-For` do `tailscale serve` antes de fixar `KOINON_TRUSTED_PROXY_COUNT`.

**NO-GO** para fase 3, PX 06, deploy, merge na `main`, publicação de imagens e qualquer provedor real (Evolution, Meta e afins).
