# Salmo23 · RC2 em produção (demonstração e prospecção)

Escrito em 12/12/2026. **Nenhum comando deste documento foi executado.** Alvo: `3cb6d330b6e2ba1e14f3feae1a3bc29118a37461` (tag `hml-commercial-rc2-3cb6d33`, CI `48932876731` verde). Escopo: demonstração e prospecção, **sem dados reais de igrejas ou membros**.

## 0. Auditoria (feita em 12/12, somente leitura)

**Commits exclusivos da `main`** (`c0aeb81`, `26bddff`, `366e98f`, `e637ea1`, `b0f2e63`): são os merges dos PRs 15 a 19. Em todos, a árvore é idêntica à do segundo pai, que já está na RC2; o diff combinado é vazio. A árvore da `main` é igual à da base comum (`1e6497c`). A simulação `git merge-tree` de `main` + RC2 termina sem conflito e produz **exatamente a árvore da RC2** (`f96d8405`). Nada a portar, nada se perde.

**Domínio:** `salmo23.tech` já resolve para `189.12.105.188`, com HTTPS (Let's Encrypt, até 09/03/2027), HSTS, Caddy e Next.js. A versão no ar é antiga (`/cadastro`, `/recuperar-senha`, `/privacidade` e `/auth/confirm` dão 404), coerente com o `ca77c65` informado em 09/12. É uma **atualização**, não uma instalação. `www` resolve, mas não tem TLS: divulgue só `https://salmo23.tech`.

**Banco:** de `ca77c65` para a RC2 entram **15 migrations** (`20261214120000` a `20261223120000`), nenhuma antiga alterada, sem `drop table/column` nem `truncate`. Não verificado: o que o Supabase de produção tem de fato (o bloco 5 confere).

## 1. Consolidação da release (PC; independente do deploy)

A produção é instalada pelo SHA, então o merge pode ficar para depois. Só execute com decisão explícita. Antes, confira no painel se algum serviço publica a `main` automaticamente.

```powershell
gh pr create --base main --head launch/commercial-rc2 --title "Release RC2 (Salmo23)" --body "Consolida a RC2 homologada (3cb6d33). A arvore resultante e identica a da RC2."
```

Depois do CI verde, usar **merge commit** (sem squash nem rebase) e conferir que as árvores batem (saída vazia):

```powershell
git fetch origin; git diff --stat origin/main 3cb6d330b6e2ba1e14f3feae1a3bc29118a37461
```

## 2. VPS: inspeção (somente leitura)

```bash
cd /opt/koinon/app
git status --porcelain            # deve sair vazio
git log -1 --format='%H %s'       # esperado: ca77c65…
free -h; df -h / ; sudo docker compose ls
grep -E '^(SITE_ADDRESS|CADDY_BIND_IP|KOINON_CORS_ALLOWED_ORIGINS|NEXT_PUBLIC_SUPABASE_URL)=' /opt/koinon/config/production.env
grep -E '^KOINON_APP_ORIGIN=' /opt/koinon/config/frontend.env || echo "KOINON_APP_ORIGIN ausente"
# Isolamento: compara as chaves públicas sem imprimi-las
p=$(grep '^NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=' /opt/koinon/config/production.env | cut -d= -f2- | sha256sum)
h=$(sudo grep '^HML_ANON_KEY=' /opt/koinon-hml/config/hml.env | cut -d= -f2- | sha256sum)
[ "$p" = "$h" ] && echo "PARE: chaves IGUAIS" || echo "chaves distintas: ok"
```

Pare se: o checkout tiver alterações, o commit não for o esperado, `NEXT_PUBLIC_SUPABASE_URL` não for o projeto `https://<ref>.supabase.co` de produção, ou houver pouco disco (o build é feito na VPS, ao lado da homologação).

Isolamento já garantido pelo repositório: projetos Compose (`koinon` × `koinon-hml`), imagens (`koinon/*` × `koinon-hml/*`), checkouts, arquivos de ambiente e bancos são distintos. Nada abaixo toca `/opt/koinon-hml`.

## 3. VPS: trazer o código

```bash
cd /opt/koinon/app && git fetch origin launch/commercial-rc2 && git cat-file -t 3cb6d330b6e2ba1e14f3feae1a3bc29118a37461
```

Deve responder `commit`. Se a VPS não tiver acesso ao GitHub, gere um bundle no PC e envie (troque `usuario@vps`):

```powershell
git bundle create "$env:TEMP\salmo23-rc2.bundle" ca77c65..refs/tags/hml-commercial-rc2-3cb6d33
```

```powershell
scp "$env:TEMP\salmo23-rc2.bundle" usuario@vps:/tmp/
```

```bash
cd /opt/koinon/app && git fetch /tmp/salmo23-rc2.bundle refs/tags/hml-commercial-rc2-3cb6d33 && git cat-file -t 3cb6d330b6e2ba1e14f3feae1a3bc29118a37461
```

## 4. VPS: backup do banco e da configuração

Não use `deploy/production/backup-db.sh` nesta rodada: ele não inclui o schema `koinon_private` (identidades) e passa a URL em `PGDATABASE`, que o `libpq` não interpreta como URL. Os dados de conexão vêm do painel do Supabase de produção, botão **Connect**, opção **Session pooler** (IPv4).

```bash
sudo install -d -m 700 /etc/koinon /srv/backups/salmo23
sudo bash -c 'umask 077; read -rp "Host do session pooler: " h; read -rp "Usuario (postgres.<ref>): " u; read -rsp "Senha do banco: " s; echo; printf "PGHOST=%s\nPGPORT=5432\nPGUSER=%s\nPGPASSWORD=%s\nPGDATABASE=postgres\nPGSSLMODE=require\n" "$h" "$u" "$s" > /etc/koinon/db.env'
```

```bash
sudo docker run --rm --env-file /etc/koinon/db.env -v /srv/backups/salmo23:/backup postgres:17 bash -ec '
umask 077; f=/backup/pre-rc2-$(date -u +%Y%m%dT%H%M%SZ).dump
pg_dump -Fc --no-owner --schema=public --schema=auth --schema=koinon_private --schema=koinon_whatsapp --schema=supabase_migrations -f "$f"
cd /backup; sha256sum "$(basename "$f")" > "$f.sha256"
echo "tabelas com dados no dump: $(pg_restore -l "$f" | grep -c "TABLE DATA")"
psql -Atc "select (select count(*) from auth.users) as usuarios, (select count(*) from public.organizations) as igrejas"
ls -lh "$f"'
```

```bash
cp -a /opt/koinon/config "/opt/koinon/config.bak-$(date -u +%Y%m%d%H%M)" && chmod 700 /opt/koinon/config.bak-*
```

Copie o `.dump` para fora da VPS. Se a contagem de igrejas mostrar dados reais de clientes, **pare**: o escopo deste roteiro muda.

## 5. Migrations no Supabase de produção

**5.1 SQL Editor do projeto de produção (somente leitura):**

```sql
select provider, issuer, audience, enabled from koinon_private.identity_issuers;
select u.email, a.active from public.platform_administrators a join auth.users u on u.id = a.user_id;
```

Precisa existir `supabase` / `https://<ref>.supabase.co/auth/v1` / `authenticated` / `true`. Se faltar, ninguém consegue acessar dados; crie (troque `<ref>`):

```sql
insert into koinon_private.identity_issuers(provider, issuer, audience, enabled)
values ('supabase', 'https://<ref>.supabase.co/auth/v1', 'authenticated', true)
on conflict (provider, issuer) do update set audience = excluded.audience, enabled = true;
```

**5.2 No PC, a partir de uma cópia limpa do SHA aprovado:**

```powershell
git worktree add --detach ..\Koinon-release 3cb6d330b6e2ba1e14f3feae1a3bc29118a37461
```

```powershell
cd ..\Koinon-release; npx --yes supabase@3.1.0 login
```

```powershell
npx --yes supabase@3.1.0 link --project-ref COLE_O_REF_DE_PRODUCAO
```

```powershell
npx --yes supabase@3.1.0 db push --dry-run
```

O dry-run deve listar **somente** as 15, de `20261214120000` a `20261223120000`. Qualquer outra coisa (inclusive pedido de `--include-all`): pare e envie a saída.

```powershell
npx --yes supabase@3.1.0 db push
```

## 6. Supabase Auth (painel de produção, antes do deploy)

1. **SMTP próprio** (Authentication > SMTP Settings): provedor com o domínio verificado (SPF, DKIM, DMARC). Use uma chave de API **nova, só de produção**; não copie a da homologação.
2. **URL Configuration:** Site URL `https://salmo23.tech`; Redirect URLs somente `https://salmo23.tech/**`.
3. **Email:** Confirm email ligado, senha mínima 10, anonymous sign-ins desligado, Google e demais provedores desligados.
4. **Email Templates:** *Reset password* = conteúdo de `supabase/templates/recovery.html`; *Confirm signup* = `supabase/templates/confirmation.html`. Assuntos em português.

## 7. VPS: configuração e deploy

```bash
cd /opt/koinon/config
set_kv() { if grep -q "^$2=" "$1"; then sed -i "s|^$2=.*|$2=$3|" "$1"; else printf '\n%s=%s\n' "$2" "$3" >> "$1"; fi; }
set_kv frontend.env   KOINON_APP_ORIGIN           https://salmo23.tech
set_kv production.env KOINON_CORS_ALLOWED_ORIGINS https://salmo23.tech
set_kv production.env SITE_ADDRESS                salmo23.tech
set_kv production.env CADDY_BIND_IP               0.0.0.0
stat -c '%a %n' *.env      # todos 600
```

O `umask 022` é obrigatório: o `update.sh` da versão instalada ainda não o define.

```bash
cd /opt/koinon/app && (umask 022; ./scripts/deploy/update.sh 3cb6d330b6e2ba1e14f3feae1a3bc29118a37461)
```

O script valida a configuração, constrói, verifica segredos nas imagens, sobe, testa a saúde e volta sozinho à revisão anterior se falhar.

```bash
cd /opt/koinon/app && ./scripts/deploy/status.sh && ./scripts/deploy/check-network-isolation.sh
sudo docker compose ls      # koinon e koinon-hml, ambos em execução
```

## 8. Conta administrativa do líder

Conta individual, com o e-mail dele, criada do zero em produção.

1. Painel de produção > Authentication > Users > **Add user > Create new user**: e-mail do líder, senha longa aleatória gerada por um gerenciador (não envie a ninguém), **Auto Confirm User** marcado.
2. SQL Editor (troque o e-mail; deve retornar 1 linha):

```sql
insert into public.platform_administrators(user_id)
select id from auth.users where email = lower('EMAIL_DO_LIDER')
on conflict (user_id) do update set active = true
returning user_id, active;
```

3. O líder abre `https://salmo23.tech/recuperar-senha`, informa o e-mail e define a própria senha.

Revogar: `update public.platform_administrators set active = false where user_id = (select id from auth.users where email = lower('EMAIL_DO_LIDER'));`

Esse administrador enxerga **todas** as igrejas e não pode ser também gestor com o mesmo e-mail. Para demonstrar as telas da igreja, use `https://salmo23.tech/demo/gestor` (dados fictícios).

## 9. Validação

```bash
for p in / /login /demo/gestor /cadastro /recuperar-senha /privacidade /platform; do curl -s -o /dev/null -w "%{http_code} $p\n" "https://salmo23.tech$p"; done
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" http://salmo23.tech
```

Esperado: `200` em todas, `307` em `/platform` (sem sessão) e `308` no HTTP.

No navegador (janela anônima, computador e celular):

- [ ] Landing abre; "Entrar" e a demonstração funcionam.
- [ ] E-mail de recuperação chega, o link abre `salmo23.tech` e a senha é salva.
- [ ] Login do líder cai em `/platform`; Igrejas e Planos abrem sem erro.
- [ ] Sair; `/platform` volta a pedir login.
- [ ] Senha errada mostra a mensagem neutra.

## 10. Rollback

```bash
cd /opt/koinon/app && (umask 022; ./scripts/deploy/rollback.sh)
```

Volta a imagem anterior. O banco **não** volta: as migrations são aditivas e não têm `down`. A versão antiga sobre o schema novo **não foi testada**. Restaurar o backup num Supabase hospedado é operação manual e separada; não a improvise.

## 11. Antes de operar com clientes reais (não bloqueia a demonstração)

| Requisito | Situação |
|---|---|
| Termos e privacidade revisados e publicados | Hoje são minutas sem vigência (`docs/legal/02-pendencias-aprovacao-juridica.md`); sem versão publicada nenhum aceite é exigido |
| Backup diário, cópia externa e restauração ensaiada | Falta; corrigir `backup-db.sh` (motivos no bloco 4) e agendar |
| Ensaio de rollback com o banco | Não feito |
| MFA para administradores | O app não tem |
| Monitoramento e alerta de queda | Falta |
| Entregabilidade de e-mail e limites contra abuso no cadastro (sem CAPTCHA) | Verificar |
| 4 vulnerabilidades altas na cadeia Firebase (`docs/reviews/px-06-npm-audit.md`) | Abertas; Firebase segue desligado |
| WhatsApp oficial (webhook, canal por igreja) | Desligado; runbook `commercial-launch-03-runbook.md` §4 e §5 |
| IP fixo, capacidade da VPS e plano do Supabase | Confirmar |
| Canal comercial na landing (`NEXT_PUBLIC_SALMO23_CONTACT_URL`) | O build de produção não recebe a variável; o botão leva à demonstração |
