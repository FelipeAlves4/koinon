# COMMERCIAL LAUNCH 03 · Prontidão operacional (salmo23.tech)

Escrito em 11/12/2026. **Nenhum comando abaixo foi executado**: nada foi feito na VPS, no DNS, no Supabase remoto, na Meta nem em serviço pago. Cada bloco precisa de autorização explícita do responsável antes de rodar. Complementa `commercial-launch-02-runbook.md` (roteiro da primeira igreja, SMTP, monitoramento). Nunca cole segredos em chat, issue ou commit.

## 1. O que o repositório passou a trazer (sem efeito até alguém aplicar)

| Peça | Arquivo | Efeito por padrão |
|---|---|---|
| Recuperação de senha | `src/app/recuperar-senha`, `src/app/redefinir-senha`, link em `/login` | Ativa no app; só funciona de ponta a ponta com SMTP + template (§3) |
| Template do e-mail de recuperação | `supabase/templates/recovery.html` (+ `config.toml` local) | Só o Supabase **local**. O hospedado precisa colar o texto no Dashboard (§3) |
| Rota do webhook da Meta | `deploy/conf.d/whatsapp-webhook.caddy.example` | **Nenhum**: só vale depois de copiar para `deploy/conf.d/whatsapp-webhook.caddy` (§4) |
| Caddy importa `conf.d/*.caddy` (glob sem arquivos = nada) | `deploy/Caddyfile` | Comportamento idêntico ao anterior: app inteiro → frontend; a api continua sem porta pública |
| Override opt-in: Caddy na rede interna `frontend_api` + pasta `conf.d` | `deploy/compose.whatsapp-webhook.yml` | **Nenhum** até ser usado com `-f` (o compose de produção e o check de isolamento ficam intocados) |
| Backup / prova de restauração | `deploy/production/backup-db.sh` | Só roda quando chamado |
| Operação do canal por igreja | `deploy/production/wa-operator.sh` | Só roda quando chamado |

Limitações honestas: os dois scripts passaram em `bash -n`, mas **não foram executados** (sem Docker/psql neste computador); o Caddyfile **não foi validado** com o binário (sem Caddy aqui): rode `caddy validate` (§4, passo 3) antes de recarregar.

## 2. Isolamento produção × homologação

- Homologação (`deploy/homologation`, projeto Compose `koinon-hml`, borda Tailscale, `GOTRUE_MAILER_AUTOCONFIRM=true`) **não é tocada** e **não serve** para validar confirmação de e-mail nem o webhook comercial.
- Produção: projeto Supabase **separado** (ou instância própria), arquivo de ambiente próprio (`chmod 600`, fora do git), segredos gerados de novo (`openssl rand -hex 32`), `KOINON_APP_ORIGIN=https://salmo23.tech`, `KOINON_CORS_ALLOWED_ORIGINS=https://salmo23.tech`, `SITE_ADDRESS=salmo23.tech`, `CADDY_BIND_IP=0.0.0.0`. Nunca reutilizar chave, token da Meta ou URL de banco da homologação.
- A api (`docker-compose.production.yml`) fica nas redes internas `frontend_api` e `services`; **nenhuma porta publicada**. O Caddy só a alcança pela rota allowlist do §4.

## 3. Autenticação: Site URL, Redirects, SMTP, confirmação, recuperação (Supabase hospedado, Dashboard)

Precisa de autorização. Ordem:
1. **SMTP** (Authentication > SMTP Settings): host/porta/usuário/senha do provedor escolhido, remetente `no-reply@salmo23.tech`; antes, SPF/DKIM/DMARC no DNS (runbook 02 §2). Sem SMTP próprio o limite do Supabase barra clientes reais.
2. **URL Configuration**: Site URL `https://salmo23.tech`; Redirect URLs **somente** `https://salmo23.tech/**` (remover `localhost` e curingas de terceiros). A recuperação pede o redirecionamento `https://salmo23.tech/redefinir-senha`, montado só a partir de `KOINON_APP_ORIGIN` (nunca do cabeçalho da requisição) e sem parâmetro `next`: não há redirecionamento aberto.
3. **Confirm email = LIGADO**, Anonymous sign-ins desligado, Google e demais provedores desligados, senha mínima 10.
4. **Email Templates > Reset password**: assunto `Salmo23: crie uma nova senha` e o corpo de `supabase/templates/recovery.html` (o link usa `{{ .SiteURL }}/redefinir-senha?token_hash={{ .TokenHash }}`). Por quê: o token só é consumido quando a pessoa **envia o formulário** de nova senha, então leitores automáticos de e-mail que abrem o link não o gastam, e funciona se a pessoa abrir o e-mail em outro aparelho. (O link padrão `{{ .ConfirmationURL }}` também funciona neste mesmo aparelho; o app aceita `?code=`.) Traduzir também **Confirm signup**.
5. **Rate Limits**: manter padrões ou reduzir (e-mails por hora, tentativas de login).
Verificação (caixa sua): pedir recuperação para um e-mail existente e para um inexistente: a tela é a mesma ("Se o e-mail puder ser usado…"); só o existente recebe e-mail; abrir o link, definir senha de 10+ caracteres, ser levado a `/login` com "Senha alterada"; o link usado de novo mostra "não é válido ou já foi usado"; as outras sessões foram encerradas.

## 4. Webhook oficial da Meta (rota Caddy restrita)

Precisa de autorização (altera o Caddy em produção). Na VPS, na pasta do projeto:
```bash
# 1. Backup da configuração atual (rollback)
mkdir -p ~/rollback/$(date -u +%Y%m%d) && cp -a deploy/Caddyfile deploy/conf.d ~/rollback/$(date -u +%Y%m%d)/
# 2. Ativar a rota (cópia, não edição)
cp deploy/conf.d/whatsapp-webhook.caddy.example deploy/conf.d/whatsapp-webhook.caddy
# 3. Validar ANTES de recarregar (imagem fixada no compose)
docker run --rm -v "$PWD/deploy/Caddyfile:/etc/caddy/Caddyfile:ro" -v "$PWD/deploy/conf.d:/etc/caddy/conf.d:ro" -e SITE_ADDRESS=salmo23.tech caddy:2.11.9-alpine caddy validate --config /etc/caddy/Caddyfile
# 4. Recriar o Caddy (muda rede e volume) e conferir
docker compose -f docker-compose.production.yml -f deploy/compose.whatsapp-webhook.yml up -d caddy
docker compose -f docker-compose.production.yml -f deploy/compose.whatsapp-webhook.yml ps caddy
# Atualize em scripts/deploy/check-network-isolation.sh: assert_networks caddy 'koinon_ingress koinon_frontend_api'
```
Provas (de qualquer máquina; o token abaixo é só o **teste negativo**, não é o real):
```bash
U=https://salmo23.tech/api/v1/communication/whatsapp/cloud/webhook
curl -s -o /dev/null -w "%{http_code}\n" -X GET "$U?hub.mode=subscribe&hub.verify_token=errado&hub.challenge=abc"   # 403 (ou 404 se o provedor Cloud ainda está desligado)
curl -s -o /dev/null -w "%{http_code}\n" -X POST "$U" -d '{}'                                                    # 401 (sem assinatura) ou 404 (Cloud desligado)
curl -s -o /dev/null -w "%{http_code}\n" -X PUT "$U"                                                             # 405 (recusado no Caddy)
curl -s -o /dev/null -w "%{http_code}\n" https://salmo23.tech/api/v1/status                                        # resposta do FRONTEND, não da api
curl -s -o /dev/null -w "%{http_code}\n" https://salmo23.tech/api/v1/communication/whatsapp/cloud/webhook/x     # frontend (404 dele), nunca a api
```
Variáveis da api para o provedor Cloud (arquivo de ambiente de produção, `chmod 600`; nomes e geração em `docs/operations/wa02-meta-cloud-demo.md` e `deploy/env/api.env.example`): `KOINON_WHATSAPP_CONNECTIONS_PROVIDER=cloud`, `KOINON_WHATSAPP_CLOUD_ENABLED=true`, token de verificação (≥ 16 caracteres, diferente do App Secret), App Secret, chave de cifra das credenciais. Depois `docker compose -f docker-compose.production.yml up -d api`. Na Meta (conta do dono): URL do webhook = a de cima, token de verificação, assinar `messages`. **Evolution e Google seguem desligados.**
**Rollback:** `rm deploy/conf.d/whatsapp-webhook.caddy && docker compose -f docker-compose.production.yml up -d caddy` (sem o override o Caddy sai de `frontend_api`; o endpoint volta ao frontend, que responde 404); desligar o provedor: `KOINON_WHATSAPP_CLOUD_ENABLED=false` e `up -d api`.

## 5. Canal WhatsApp por igreja (operação assistida e segura)

Pré-requisitos: migrations aplicadas (§6), provedor Cloud ligado (§4), igreja **Ativa** com contrato e Pix confirmados. A igreja entrega WABA id, phone number id e modelo aprovado; o **token permanente da Meta nunca passa por chat**: é digitado no prompt escondido.
```bash
export KOINON_ADMIN_DB_URL_FILE=/etc/koinon/admin-db.url            # chmod 600; URL administrativa do banco de produção
export KOINON_OPERATOR_DSN_BASE='host-do-banco:5432/postgres?sslmode=require'   # sem usuário nem senha
./deploy/production/wa-operator.sh connect --organization <uuid-da-igreja> --waba <waba-id> --phone-number-id <id>
./deploy/production/wa-operator.sh template --organization <uuid> …   # opções: flask whatsapp template --help
./deploy/production/wa-operator.sh pause-all                          # emergência: pausa todos os envios; resume-all retoma
```
O papel `koinon_wa_operator` fica **sem login**, ganha senha efêmera só durante o comando e volta a `nologin` ao final. Conferência: a página `/platform/igrejas/<id>` mostra o estado **real** do canal (só vale "Conectado" em canal não simulado). Se o script não puder rodar (host de banco restrito), o plano B é executar manualmente as funções `koinon_whatsapp.operator_*` por psql com esse mesmo papel.

## 6. Migrations, backup e rollback

Antes de qualquer `db push` (Codex é dono da colisão `20261217120000`; esta branch não renumera nada):
```bash
ls supabase/migrations | cut -c1-14 | sort | uniq -d     # deve sair vazio
export KOINON_DB_URL_FILE=/etc/koinon/db.url KOINON_BACKUP_DIR=/srv/backups/salmo23   # URL do banco em arquivo chmod 600
./deploy/production/backup-db.sh                                  # gera .dump + .sha256, retém 14
./deploy/production/backup-db.sh --verify /srv/backups/salmo23/<arquivo>.dump    # restaura num Postgres descartável e conta linhas
supabase db push --dry-run                                        # só as migrations esperadas (…219…, …220…, …221…)
```
Depois do `db push` real: rodar os passos 1 a 5 do roteiro (runbook 02 §7). **Rollback de banco = restaurar o backup** (as migrations são aditivas, sem `down`). **Rollback do app** = voltar a tag/imagem anterior do `frontend` e `api` (`docker compose … up -d`). **Rollback de borda** = §4. Copie o `.dump` para fora da VPS e agende `cron` diário (`0 3 * * * …/backup-db.sh`); o plano gratuito do Supabase não garante backup diário.

## 7. Autorizações pedidas (nada abaixo foi feito)

1. DNS `A`/`AAAA` de `salmo23.tech` para a VPS e abrir 80/443; `CADDY_BIND_IP=0.0.0.0`, `SITE_ADDRESS=salmo23.tech`, `KOINON_APP_ORIGIN`/`KOINON_CORS_ALLOWED_ORIGINS` (§2).
2. Dashboard do Supabase de produção: SMTP, Site URL, Redirect URLs, Confirm email, template de recuperação (§3). Escolha e criação da conta do provedor de SMTP (gratuito).
3. Ativar a rota do webhook e recriar o Caddy (§4); ligar o provedor Cloud na api; cadastro do app/webhook na conta Meta do dono.
4. Backup e `supabase db push` das migrations pendentes, **após** o Codex resolver a colisão (§6).
5. Primeira execução do `wa-operator.sh` por igreja (§5) e do roteiro da primeira igreja (runbook 02 §7).

## 8. SMTP da HOMOLOGAÇÃO (Resend), passo a passo

Escopo: **só** a pilha `koinon-hml` (Supabase self-hosted GoTrue `v2.197.0` em `deploy/homologation`). Produção, Google, Evolution, Flask público e migrations ficam intocados. Remetente `Salmo23 <acesso@mail.salmo23.tech>`, `smtp.resend.com:587` (STARTTLS), usuário `resend`.

**O que a inspeção do repositório mostrou (a VPS não foi acessada):**
- O Auth roda com `GOTRUE_MAILER_AUTOCONFIRM=true` e **sem SMTP**; `GOTRUE_SITE_URL=${HML_APP_ORIGIN}` e `GOTRUE_URI_ALLOW_LIST` era só `${HML_APP_ORIGIN}` (sem o caminho de redefinição).
- A rede `core` é `internal: true`: o Auth **não tem internet**. SMTP exige um caminho de saída fixo. Por isso há um relé mínimo (`smtp-relay`, nginx, `deploy/homologation/smtp/nginx.conf`): TCP puro só para `smtp.resend.com:587` (o Auth negocia STARTTLS e valida o certificado real; o relé nunca vê a chave), sem registro de acesso, e serve os dois modelos de e-mail na rede interna. Ele é **independente do Compose** (contêiner `koinon-hml-smtp-relay`, sem restart, somente leitura, `cap_drop ALL`, 48 MB), na mesma lógica do `meta-out` do WA-META.
- Mudanças em `compose.yaml` (auth e `tools`), verificadas por `policy-check.py` e `policy-selftest.py` (32 mutações reprovadas): variáveis `HML_SMTP_*`, `HML_AUTH_AUTOCONFIRM` (padrão `true`: **sem preencher nada o comportamento atual se mantém**), assuntos em português, URLs dos modelos, `GOTRUE_URI_ALLOW_LIST=${HML_APP_ORIGIN},${HML_APP_ORIGIN}/**` (cobre `/redefinir-senha`, sem curingas de outros domínios) e a sonda `smtp-probe.mjs` no perfil `tools`.
- **Contas de teste existentes** (`*@koinon.invalid`, criadas com `email_confirm:true`) **continuam confirmadas e podem entrar**; só **novos** cadastros passam a exigir e-mail. Elas não recebem e-mail (domínio `.invalid`): redefinição de senha delas só pelo administrador.
- **Confirmação de e-mail (resolvida no app):** `/auth/confirm?token_hash=…&type=signup` (Next.js). O e-mail aponta para o **app** (`{{ .SiteURL }}/auth/confirm…`), nunca para o GoTrue privado. A página só mostra um botão; o token é consumido **ao clicar** (`verifyOtp({type:'signup'})`), então leitores automáticos de e-mail não o gastam. Expirado, inválido e já usado dão a mesma mensagem. O destino depois de confirmar nunca vem da URL: vem do cookie `s23_after_confirm` gravado pelo próprio cadastro neste navegador (ex.: voltar ao convite) e passa por `safeNextPath` (só `/area`, `/platform` e `/convite/<43>`). Em outro aparelho cai em `/area` e o gestor reabre o link do convite. Vínculo a igreja continua exigindo `email_confirmed_at` no banco (`accept_organization_invite`, teste SQL existente).

### 8.1 Revisão do SMTP antes de executar (evidências)
| Requisito | Resultado |
|---|---|
| Hostname da validação TLS = certificado do Resend | O Auth conecta a `smtp.resend.com` (alias do relé na rede interna) e valida STARTTLS contra esse nome. Provado de fora do relé em 11/12: TLS 1.3, certificado `*.resend.com` (Let's Encrypt) válido e `checkServerIdentity` ok. Depois do relé, `smtp.sh tls-check` repete a prova pelo caminho real. Nenhuma validação é desligada (nem no relé, nem em `GOTRUE_SMTP_*`) |
| Relé não termina TLS nem registra credenciais | `nginx` em modo **stream** sem `ssl`: repasse TCP; o `AUTH` só ocorre depois do STARTTLS, cifrado de ponta a ponta; sem `access_log`; `error_log` em `warn` |
| Só o destino autorizado | `proxy_pass` fixo em `smtp.resend.com:587` (o `map` não tem outra saída); o bloco http só serve `/confirmation.html` e `/recovery.html` (404 no resto) |
| Backup/rollback preservam credenciais | `backup` copia o `hml.env` inteiro (`cp -p`, modo 600, pasta 700, sha256). `configure` grava o caminho do backup **anterior à configuração**; `rollback` restaura **esse** (confere o sha256) e refaz o 600. As credenciais da homologação (banco, JWT) ficam idênticas; só some a chave do Resend |
| `hml.env` 600 | `status`, `check`, `configure`, `apply` e `rollback` conferem `600` e dono; `configure` escreve num temporário 600 na mesma pasta e troca por `mv` |
| Modelos acessíveis pelo Auth | `smtp.sh check` busca os dois arquivos em `http://hml-mail:8081` de dentro da rede `core` e confere que usam `token_hash` (e não `ConfirmationURL`); `configure` e `apply` se recusam a prosseguir sem isso |
Limites conhecidos: quem estiver no grupo `docker` da VPS enxerga a chave via `docker inspect` do Auth (inerente ao Compose; a VPS já confia nesse grupo); GoTrue usa STARTTLS oportunista na 587, mas o Resend o anuncia e `tls-check` falha se não anunciar.

### 8.2 Atualizar o código da homologação (os scripts novos ainda não existem na VPS)
Leitura somente, primeiro:
```bash
cd /opt/koinon-hml/app
git status -sb && git log -1 --oneline            # árvore deve estar limpa (set_version recusa árvore suja)
git remote -v | head -2                           # origem = o repositório do projeto
stat -c '%a %U %n' /opt/koinon-hml/config/hml.env # esperado: 600 koinon
deploy/homologation/status.sh                     # estado atual; nada é alterado
```
Atualizar o checkout (não toca a produção, que vive em `/opt/koinon/app`):
```bash
cd /opt/koinon-hml/app
git fetch origin launch/px-06-stabilization
git log --oneline HEAD..origin/launch/px-06-stabilization | head      # confira o que vai entrar
git checkout --detach origin/launch/px-06-stabilization               # ou o SHA do commit informado
git log -1 --oneline && git status -sb
```
Rebuild do `web` e recriação (mantém `HML_AUTH_AUTOCONFIRM` como está no `hml.env`; sem as chaves novas continua autoconfirmando). **Exige `/auth/confirm` no app**, por isso vem antes do SMTP:
```bash
deploy/homologation/up.sh        # preflight, build vigiado do web/api e recriação; aborta sem deixar nada pela metade
deploy/homologation/status.sh --smoke
```
Depois siga a sequência de §8.3.

### 8.3 Execução do SMTP (um comando por vez; a chave só é digitada no passo 4)
```bash
cd /opt/koinon-hml/app/deploy/homologation
./smtp.sh status        # 1. leitura: configuração sem segredos, relé, contagem de contas, permissão do hml.env
./smtp.sh backup        # 2. backup do hml.env com sha256
./smtp.sh relay on      # 3. relé (só smtp.resend.com:587 + modelos)
./smtp.sh check         #    modelos acessíveis, 600, relé
./smtp.sh tls-check     #    certificado real do Resend pelo relé, validação padrão
./smtp.sh configure     # 4. o terminal pede a chave e NÃO a exibe
./smtp.sh apply         # 5. recria só o Auth; prova "autoconfirm":false
./smtp.sh test-send seu-email@exemplo.com   # 6. 2 e-mails reais (confirmação e recuperação); só prova ENTREGA
./smtp.sh test-cleanup  # 7. remove a sonda
```
Falhou ou quer voltar: `./smtp.sh rollback`. Chave exposta: revogue no painel do Resend e apague `state/backups/hml.env.*` antigos.

**Correção do relé (hotfix, 11/12):** o relé roda como `101:101` com rootfs somente leitura. Dois erros reais na VPS tinham a mesma causa de fundo (nada no contêiner era gravável/legível pelo 101): (1) `nginx.conf` e modelos em 600/700 por causa do `umask 077` do checkout e (2) `mkdir() /var/cache/nginx/client_temp` num tmpfs de root. Agora `smtp.sh relay on` copia `nginx.conf` e os modelos para `state/smtp-relay/` com modo explícito (0644/0755), monta os dois `:ro`, e usa `tmpfs` do usuário 101 (`uid=101,gid=101,mode=0700`) em `/tmp` (pid) e `/var/cache/nginx` (os 5 temporários do nginx, declarados no `nginx.conf`). Caminhos de escrita do nginx, todos cobertos: pid, 5 diretórios temporários e stderr (sem log em arquivo, sem lock). O DNS do relé usa `resolver 1.1.1.1 9.9.9.9` (não o DNS do Docker, que devolveria o próprio alias `smtp.resend.com`). `smtp-relay-check.py` (estático, no CI) reprova regressões; `smtp.sh check` confere o contêiner em execução (usuário, rootfs RO, cap_drop ALL, sem porta publicada, sem erro grave no log).

**Cache de imagens do Next (EACCES `/app/.next/cache/images`):** a imagem do frontend agora cria `/app/.next/cache` como `node:node` 0755. Um volume nomeado já existente continua dono root e não herda isso; como é só cache (regenerável), recrie-o uma vez, depois do rebuild do frontend: `dc stop web && docker volume rm koinon-hml_next-cache && dc up -d web` (a saída de `docker volume ls` confirma o nome). Sem root, sem `chmod 777`.

**Congregações pelo gestor (migration `20261222120000_manager_congregations.sql`):** é uma migration nova e ainda NÃO aplicada na homologação; aplique-a pelo mesmo procedimento das seis anteriores (§9), antes de testar `/area/congregacoes`. Aceite: (1) gestor sem congregação vê a orientação e cadastra a primeira; (2) aprovar um novo membro sem congregação mostra a mensagem específica; (3) desativar mantém pessoas e histórico; (4) colaborador não vê o item nem consegue chamar as funções.

### 8.4 Aceite com e-mail real (a entrega do e-mail NÃO basta)
Use um navegador no aparelho que acessa a homologação pelo Tailscale (`HML_APP_ORIGIN`), com duas caixas suas (ex.: `voce+gestor@…` e `voce+recupera@…`). Marque cada item com o que você viu; me envie só os resultados (nunca senhas, links nem a chave). Prova de estado, somente leitura, a qualquer momento: `./smtp.sh evidence voce+gestor@…`.
| # | Ação | Esperado |
|---|---|---|
| 1 | `…/cadastro` com `voce+recupera@…`, senha de 10+ caracteres | "Se o e-mail puder ser usado, enviamos as instruções" (igual para e-mail já cadastrado) |
| 2 | Tentar entrar **antes** de confirmar | "Não foi possível entrar" (`evidence`: `email_confirmado=f`) |
| 3 | Caixa de entrada | De `Salmo23 <acesso@mail.salmo23.tech>`, assunto "Salmo23 - confirme seu e-mail", em português, botão para `…/auth/confirm?token_hash=…` do **app** (não `hml-supabase.internal`) |
| 4 | Abrir o link e **só olhar** (não clicar) | Página "Confirmar e-mail" com botão; `evidence` ainda `f` (o token não foi gasto) |
| 5 | Clicar em "Confirmar e-mail" | Vai para `/area`; `evidence`: `email_confirmado=t` |
| 6 | Voltar ao e-mail e usar o **mesmo link** de novo | "Este link de confirmação não é mais válido" (reutilizado) |
| 7 | Sair e entrar com e-mail e senha | Entra em `/area` |
| 8 | `/login` > "Esqueci minha senha" com `voce+recupera@…`; depois com um e-mail inexistente | Mesma mensagem nos dois; só o existente recebe e-mail ("Salmo23 - crie uma nova senha") |
| 9 | Abrir o link de recuperação, definir nova senha | `/login` com "Senha alterada"; senha antiga recusada, nova aceita; link reutilizado: "não é válido ou já foi usado" |
| 10 | Admin da homologação (`admin@koinon.invalid`; a senha de teste está em `HML_E2E_PASSWORD` no `hml.env`, leia só no terminal da VPS) cria a igreja, registra contrato/Pix, ativa e cria o **convite do gestor** para `voce+gestor@…` | Link `…/convite/…` copiado uma vez |
| 11 | Janela anônima: abrir o convite > "Criar conta" com `voce+gestor@…` | "Enviamos as instruções" |
| 12 | Link de confirmação **neste mesmo navegador** > "Confirmar e-mail" | Volta ao **convite** (cookie do cadastro), logado |
| 13 | "Aceitar convite" | `/area` da igreja; `evidence`: `vinculos_ativos=1`. Outro gestor não vê esta igreja |
| 14 | Negativo: nova conta com outro e-mail seu **sem confirmar** tenta usar o convite | Não entra (e o banco recusa o aceite: `email_confirmed_at` obrigatório) |
Reprovou algum item? Pare, rode `./smtp.sh status` e me diga o número do item e a mensagem exibida.

## 9. Implantação consolidada na homologação (uma única versão)

**Candidato:** branch `launch/commercial-final-auth` = `launch/commercial-release-01` + os commits de e-mail/SMTP desta linha (merge sem tocar a branch do Codex) + um ajuste de integração: o cadastro de **membro por convite da comunidade** (`signUpForCommunity`) agora grava o cookie `s23_after_confirm`, senão, com o novo e-mail de confirmação (`/auth/confirm`), o membro cairia em `/area` em vez de voltar ao convite. A VPS está em `3601120` (ancestral do candidato: 54 commits à frente).

### 9.1 Pontos de atenção (achados da revisão)
1. **Erro do `restore-check.sh`.** O script só **conta** linhas `error:` do `pg_restore` e depois compara a "impressão digital" (`fingerprint.sql`), que cobre **só tabelas** (linhas e conteúdo). Funções, políticas RLS, grants, triggers e extensões **não** são provados por ela. Se algum erro for de objeto que não é tabela, a prova de reversão está incompleta. Causa ainda desconhecida: classifique antes do deploy (§9.3, passo 2), em banco temporário, sem tocar o banco em uso.
2. **`up.sh` desfaz o WA-META.** `up.sh` recria `api` com o `compose.yaml` padrão (Mock) e não carrega o overlay (`HML_WA_META` herdado é recusado de propósito). Efeito: a api volta a Mock e `meta-in`/`meta-out` ficam órfãos no ar. **Preservados** (não são tocados): `config/wa-meta.env` (fora do Git), banco e canais (volume `db-data`; só `down.sh --volumes` o apaga), operador `koinon_wa_operator` (nologin). **Obrigatório depois do `up.sh`:** `wa-meta.sh check && wa-meta.sh on && wa-meta.sh probe`. O `wa-meta.sh` do candidato é maior (subcomando `operator`, 42 linhas); ele exige as funções `koinon_whatsapp.operator_*` das migrations novas, então só vale depois do `up.sh`.
3. **Migrations.** A homologação aplica por **nome de arquivo** (`hml_ops.state`), cada uma em transação única, em ordem lexical, só as pendentes: 6 novas (`20261217150000_member_experience_01`, `20261218120000_member_experience_02`, `20261219130000_member_experience_03`, `20261220120000_legal_01_…`, `20261221120000_commercial_launch_01`, `20261221120517_manager_product_tour`). Sem versões duplicadas (a colisão `20261217120000` foi resolvida renumerando a ME 01 para `…150000`). As duas primeiras têm versão **menor** que a última já aplicada (`20261219120000_whatsapp_cloud_channel`): inofensivo aqui; em **produção/`supabase db push` exige `--include-all`** (e backup antes). Nenhuma migration nova nesta linha de e-mail.
4. **Bundle.** `import-bundle.sh` não mudou. Precisa dos SHAs completos, da base **igual ao HEAD da VPS** (`36011203656dcf22d8ad1bbfa1877516a56d36d1`), do alvo publicado em branch no GitHub e de uma tag de referência. O bundle é `BASE..tag` e a base é pré-requisito (a VPS a tem).

### 9.2 No seu computador (PowerShell), depois que o CI do candidato estiver verde
```powershell
$ErrorActionPreference = "Stop"
cd "C:\Users\Usuário\OneDrive\Área de Trabalho\Koinon"
git fetch origin launch/commercial-final-auth
$BASE = "36011203656dcf22d8ad1bbfa1877516a56d36d1"
$ALVO = (git rev-parse origin/launch/commercial-final-auth).Trim(); $ALVO
if ($ALVO -notmatch '^[0-9a-f]{40}$') { throw "SHA inválido" }
git merge-base --is-ancestor $BASE $ALVO; if ($LASTEXITCODE) { throw "a base não é ancestral do alvo" }
if (git branch --all --contains $ALVO | Select-String "aud-02") { throw "o alvo contém a linhagem privada aud-02" }
$REF = "hml-final-auth-" + $ALVO.Substring(0,7)
git tag $REF $ALVO
$B = "$env:TEMP\koinon-final-auth.bundle"
git bundle create $B "$BASE..refs/tags/$REF"
git bundle verify $B; if ($LASTEXITCODE) { throw "bundle inválido" }
git bundle list-heads $B                      # deve listar refs/tags/$REF
$H = (Get-FileHash $B -Algorithm SHA256).Hash.ToLower(); $H
$REF; $ALVO                                   # anote os três valores para a VPS
$VPS = "<usuario@endereco>"                   # só no seu terminal
ssh $VPS "install -d -m 700 /opt/koinon-hml/incoming"
scp $B "${VPS}:/opt/koinon-hml/incoming/koinon-final-auth.bundle"
scp deploy/homologation/import-bundle.sh "${VPS}:/opt/koinon-hml/incoming/import-bundle.sh"
```

### 9.3 Na VPS (SSH interativo), em ordem
```bash
# 1. Somente leitura: estado antes (guarde a saída)
cd /opt/koinon-hml/app && git rev-parse HEAD && git status --porcelain | wc -l      # 36011203656d…, 0
bash deploy/homologation/wa-meta.sh status | tee ~/before-wa-meta.txt
bash deploy/homologation/status.sh | tee ~/before-status.txt

# 2. Classificar o erro do restore-check (banco temporário; o banco em uso não é tocado; o log fica em 600 e traz só nomes de objetos)
bash <<'EOF'
set -euo pipefail; umask 077
source /opt/koinon-hml/app/deploy/homologation/lib.sh; guard_identity; set_version
dir="$HML_ROOT/backups/pre-commercial-release-01"; scratch="hml_diag_$$"
adm() { dc exec -T db psql -h 127.0.0.1 -U postgres -d template1 -v ON_ERROR_STOP=1 "$@" </dev/null; }
trap 'adm -qAt -c "drop database if exists $scratch" >/dev/null 2>&1 || true' EXIT
adm -q -c "create database $scratch"
dc exec -T db pg_restore -h 127.0.0.1 -U postgres -d "$scratch" --no-owner --no-acl < "$dir/db.dump" 2> ~/restore-diag.err || true
echo "linhas com error:  $(grep -c 'error:' ~/restore-diag.err || true)"
grep -E 'error:' ~/restore-diag.err | sed -E 's/^pg_restore: //' | cut -c1-200 | sort | uniq -c | sort -rn | head -20
grep -E '^pg_restore: from TOC entry' ~/restore-diag.err | sed -E 's/.*; [0-9]+ [0-9]+ ([A-Z ]+) .*/\1/' | sort | uniq -c   # tipos de objeto afetados
EOF
```
Leitura do resultado: erros só de `EXTENSION`/`COMMENT ON EXTENSION`/papéis internos do Supabase (`supabase_admin` etc.) ou de objetos que a imagem já cria = benignos; qualquer `FUNCTION`, `POLICY`, `TRIGGER`, `VIEW`, `GRANT`/`ACL` do schema `public`, `koinon_private` ou `koinon_whatsapp` = **bloqueador** (me envie as linhas, sem dados). **Não prossiga com o deploy sem classificar.**
```bash
# 3. Novo backup e prova de restauração (rótulo novo; nunca sobrescreve)
bash deploy/homologation/backup.sh pre-final-auth
bash deploy/homologation/restore-check.sh pre-final-auth
# 4. (opcional, recomendado) pausar envios do WhatsApp durante a janela; revertido no passo 9
bash deploy/homologation/wa-meta.sh operator pause-all
# 5. Trazer o código (só o checkout; não muda contêineres nem banco)
ALVO=<SHA do passo 9.2>; BASE=36011203656dcf22d8ad1bbfa1877516a56d36d1; REF=<REF do passo 9.2>
bash /opt/koinon-hml/incoming/import-bundle.sh /opt/koinon-hml/incoming/koinon-final-auth.bundle "<H do passo 9.2>" "$REF" "$ALVO" "$BASE"
git -C /opt/koinon-hml/app rev-parse HEAD; git -C /opt/koinon-hml/app status --porcelain | wc -l      # ALVO, 0
# 6. Preflight e atualização (build vigiado, migrations pendentes, recria db/auth/rest/edge/api/web)
mkdir -p ~/hml-update && bash deploy/homologation/up.sh 2>&1 | sed 's/\x1b\[[0-9;]*m//g' | tee ~/hml-update/up.txt
bash deploy/homologation/status.sh --smoke
# 7. Restaurar o WA-META (up.sh devolve a api ao Mock)
bash deploy/homologation/wa-meta.sh check && bash deploy/homologation/wa-meta.sh on && bash deploy/homologation/wa-meta.sh probe
bash deploy/homologation/wa-meta.sh status | diff ~/before-wa-meta.txt - || true      # canais/estado iguais ao de antes
# 8. SMTP e e-mail obrigatório: sequência do §8.3 (status, backup, relay on, check, tls-check, configure, apply, test-send, test-cleanup)
# 9. Aceite com e-mail real (§8.4). Só ao concluir: bash deploy/homologation/wa-meta.sh operator resume-all
```
**Reversão** se algo falhar antes do passo 8: `wa-meta.sh off`; `echo koinon-hml | bash deploy/homologation/restore.sh pre-final-auth`; `git checkout --detach 36011203656dcf22d8ad1bbfa1877516a56d36d1`; `bash deploy/homologation/up.sh --no-build`; `wa-meta.sh on` (com o `wa-meta.sh` da base). Depois do passo 8: `./smtp.sh rollback` desfaz só o e-mail.

## 10. Atualização final da homologação (de `8ea56689aa36` para o alvo de aceitação)

Premissas: HEAD da VPS = `8ea56689aa367feb806ff053c1196e9881568c9b`; SMTP Resend e WA-META operando, com disparos **pausados** (continuam pausados: nenhum passo abaixo executa `resume-all`). O backend **não muda** neste alvo (`git diff BASE ALVO -- backend` é vazio): a imagem é reaproveitada por nova tag, e só o frontend é reconstruído. Muda: 1 migration nova (`20261222120000_manager_congregations`), o frontend (UI, `SubmitButton`, Dockerfile com `/app/.next/cache` do usuário `node`) e scripts do SMTP.

**Release Candidate 01 (`launch/commercial-rc1`):** o alvo deste §10 é a release integrada = linha funcional (`launch/smtp-relay-hotfix`, `be68f5a`) + os 4 commits aprovados da landing (`design/landing-final`, `28baa4e`), sem conflitos. O design só traz a página inicial (`src/app/page.tsx`, `landing.css`, componentes `landing/*`, imagens em `public/landing`, o texto do teste `flow.spec.ts` e a skill `unslop`): **nenhuma migration, backend, workflow ou fluxo de autenticação foi alterado**. Migrations pendentes na homologação: apenas `20261222120000_manager_congregations`. O frontend é reconstruído (landing + UI do gestor); o backend reaproveita a imagem. Portanto: use o SHA, a tag e o SHA-256 do RC1 informados na entrega, e as imagens da landing (`public/landing`, cerca de 1,5 MB) vão junto no build do frontend.

### 10.1 No seu computador (PowerShell): valores do bundle
Use o SHA, a tag, o caminho e o SHA-256 informados na entrega.
```powershell
$VPS = "<usuario@endereco>"; $B = "<caminho do bundle>"; $H = "<sha256 do bundle>"
if ((Get-FileHash $B -Algorithm SHA256).Hash.ToLower() -ne $H) { throw "bundle alterado" }
scp $B "${VPS}:/opt/koinon-hml/incoming/koinon-final-acceptance.bundle"
```

### 10.2 Na VPS, em ordem (pare no primeiro erro e me envie a saída, sem segredos)
```bash
# 1. Estado antes (somente leitura)
cd /opt/koinon-hml/app && git rev-parse HEAD && git status --porcelain | wc -l             # 8ea56689aa36…, 0
bash deploy/homologation/status.sh | tee ~/before-status.txt
bash deploy/homologation/wa-meta.sh status | tee ~/before-wa-meta.txt
bash deploy/homologation/smtp.sh status | tee ~/before-smtp.txt
sudo docker image ls --format '{{.Repository}}:{{.Tag}}' | grep -E 'koinon-hml/(frontend|backend)'   # as imagens atuais (guardadas para a reversão)
```
```bash
# 2. Backup novo e prova de restauração (rótulo novo; nunca sobrescreve). O erro único "permission denied for table secrets" (vault) já foi classificado como benigno.
bash deploy/homologation/backup.sh pre-acceptance
bash deploy/homologation/restore-check.sh pre-acceptance            # esperado: mesma impressão digital; no máximo aquele erro conhecido
bash deploy/homologation/smtp.sh backup                              # cópia do hml.env (modo 600, mtime de agora, checksum)
```
```bash
# 3. Trazer o código (só o checkout; não muda contêineres nem banco)
ALVO=<SHA>; REF=<tag>; BASE=8ea56689aa367feb806ff053c1196e9881568c9b
bash /opt/koinon-hml/incoming/import-bundle.sh /opt/koinon-hml/incoming/koinon-final-acceptance.bundle "<sha256>" "$REF" "$ALVO" "$BASE"
cd /opt/koinon-hml/app && git rev-parse HEAD && git status --porcelain | wc -l             # ALVO, 0
git diff --quiet "$BASE" "$ALVO" -- backend scripts/homologation && echo "backend inalterado: imagem reaproveitável"   # tem de imprimir a frase; senão PARE
bash deploy/homologation/smtp-backup-test.sh && python3 deploy/homologation/smtp-relay-check.py
```
```bash
# 4. Reaproveitar a imagem do backend (nova tag; o up.sh só constrói o que não existe)
NEW=$(git rev-parse --short=12 HEAD); OLD=8ea56689aa36
sudo docker tag koinon-hml/backend:$OLD koinon-hml/backend:$NEW
sudo docker image inspect koinon-hml/backend:$NEW --format '{{.Id}}' ; sudo docker image inspect koinon-hml/backend:$OLD --format '{{.Id}}'    # os dois IDs iguais
```
```bash
# 5. Atualizar: constrói SÓ o frontend, aplica a migration pendente (uma transação), recria api/web. A api volta ao Mock (esperado).
mkdir -p ~/hml-update && bash deploy/homologation/up.sh 2>&1 | sed 's/\x1b\[[0-9;]*m//g' | tee ~/hml-update/up-acceptance.txt
grep -E "aplicando|manager_congregations|construindo" ~/hml-update/up-acceptance.txt     # 1 migration; 'construindo web'; nenhum 'construindo api'
```
```bash
# 6. Corrigir o volume next-cache (só cache; dono root herdado do volume antigo). A imagem nova já cria /app/.next/cache como node:node 0755.
cd /opt/koinon-hml/app/deploy/homologation && source ./lib.sh && guard_identity && set_version
dc stop web && dc rm -f web
sudo docker volume ls --filter name=koinon-hml_next-cache --format '{{.Name}}'     # tem de listar exatamente koinon-hml_next-cache
sudo docker volume rm koinon-hml_next-cache
dc up -d --wait --wait-timeout 240 web
dc exec -T web sh -c 'id -u; ls -ld /app/.next/cache; touch /app/.next/cache/.w && rm /app/.next/cache/.w && echo cache-gravavel'   # uid ≠ 0, dono node, cache-gravavel
```
```bash
# 7. Restaurar o WA-META (o up.sh devolve a api ao Mock) e conferir que os disparos seguem pausados
bash wa-meta.sh check && bash wa-meta.sh on && bash wa-meta.sh probe
bash wa-meta.sh status | diff ~/before-wa-meta.txt - || true        # canais e estado iguais ao de antes; envios continuam pausados
```
```bash
# 8. SMTP: nada a reconfigurar (hml.env e o relé foram preservados). Só conferir.
bash smtp.sh status && bash smtp.sh check && bash smtp.sh tls-check
bash status.sh --smoke
```
Se `smtp.sh check` acusar o relé desligado: `bash smtp.sh relay on && bash smtp.sh check` (o relé está fora do Compose e normalmente sobrevive).

### 10.3 Aceite (no navegador)
1. Cadastro novo: botão mostra "Criando conta…" e não permite segundo clique; segundo pedido em seguida mostra a tela neutra com a orientação de aguardar (sem erro genérico).
2. Recuperação de senha: mesma orientação na confirmação.
3. Gestor em `/area/congregacoes`: igreja sem congregação vê a orientação; cadastrar, editar, desativar e reativar; conferir que pessoas continuam vinculadas.
4. Aprovar um membro novo sem escolher congregação: mensagem específica com link; com congregação: aprova.
5. Colaborador: o link "Congregações da igreja" (menu da conta, só gestor) não aparece; abrir `/area/congregacoes` redireciona.
6. Imagens do Next sem `EACCES` nos logs: `dc logs --since 10m web | grep -i EACCES || echo sem-EACCES`.
7. WhatsApp: continua pausado; produção intacta (`status.sh` mostra 6/6).

### 10.4 Reversão
Antes de qualquer reversão, **não** rode `resume-all`. Se algo falhar nos passos 5 a 7:
```bash
cd /opt/koinon-hml/app/deploy/homologation
bash wa-meta.sh off
echo koinon-hml | bash restore.sh pre-acceptance                 # banco, inclusive o registro da migration, volta ao estado de antes
git -C /opt/koinon-hml/app checkout --detach 8ea56689aa367feb806ff053c1196e9881568c9b
bash up.sh --no-build                                           # as imagens 8ea56689aa36 (frontend e backend) continuam no host: só ganharam tags
bash wa-meta.sh on && bash wa-meta.sh probe
bash smtp.sh check                                              # se preciso: bash smtp.sh relay on
```
O volume `next-cache` não precisa de reversão (é cache). O e-mail só precisa de `smtp.sh rollback` se o `hml.env` tiver sido alterado, o que esta atualização não faz.
