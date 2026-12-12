# Salmo23 · RC2 em produção (demonstração e prospecção)

Escrito em 12/12/2026. **Nenhum comando deste documento foi executado.** Alvo: `3cb6d330b6e2ba1e14f3feae1a3bc29118a37461` (tag `hml-commercial-rc2-3cb6d33`, CI `48932876731` verde). Escopo: demonstração e prospecção, **sem dados reais de igrejas ou membros**.

## 0. Auditoria (feita em 12/12, somente leitura)

**Commits exclusivos da `main`** (`c0aeb81`, `26bddff`, `366e98f`, `e637ea1`, `b0f2e63`): são os merges dos PRs 15 a 19. Em todos, a árvore é idêntica à do segundo pai, que já está na RC2; o diff combinado é vazio. A árvore da `main` é igual à da base comum (`1e6497c`). A simulação `git merge-tree` de `main` + RC2 termina sem conflito e produz **exatamente a árvore da RC2** (`f96d8405`). Nada a portar, nada se perde.

**Domínio:** `salmo23.tech` já resolve para `189.12.105.188`, com HTTPS (Let's Encrypt, até 09/03/2027), HSTS, Caddy e Next.js. A inspeção da VPS (12/12) confirmou a produção em `cb462460d66cd960797053febf2e05d6b2f34694` (ancestral da RC2), checkout limpo, 5,3 GB de RAM e 53 GB de disco livres, Supabase hospedado, chaves distintas da homologação e `SITE_ADDRESS`, CORS e `KOINON_APP_ORIGIN` já corretos. É uma **atualização**, não uma instalação. `www` resolve, mas não tem TLS: divulgue só `https://salmo23.tech`.

**Banco:** de `cb46246` para a RC2 entram **15 migrations** (`20261214120000` a `20261223120000`), nenhuma antiga alterada, sem `drop table/column` nem `truncate`. Não verificado: o que o Supabase de produção tem de fato (o bloco 5 confere).

## 1. Consolidação da release (PC; independente do deploy)

O PR já está aberto: https://github.com/FelipeAlves4/koinon/pull/21 (head = SHA aprovado).

A produção é instalada pelo SHA, então o merge pode ficar para depois. Só execute com decisão explícita. Antes, confira no painel se algum serviço publica a `main` automaticamente.

```powershell
gh pr checks 21
```

```powershell
gh pr merge 21 --merge --match-head-commit 3cb6d330b6e2ba1e14f3feae1a3bc29118a37461
```

Depois do CI verde, usar **merge commit** (sem squash nem rebase) e conferir que as árvores batem (saída vazia):

```powershell
git fetch origin; git diff --stat origin/main 3cb6d330b6e2ba1e14f3feae1a3bc29118a37461
```

## 2. VPS: inspeção (aprovada em 12/12)

Antes do deploy, confirme só que a imagem da versão atual existe, pois o rollback depende dela:

```bash
sudo docker image ls --format '{{.Repository}}:{{.Tag}}' | grep -E '^koinon/(frontend|backend):cb462460d66c$'
```

Devem sair **duas** linhas. Se não saírem, pare.

## 3. VPS: trazer o código

```bash
cd /opt/koinon/app && git fetch origin launch/commercial-rc2 && git cat-file -t 3cb6d330b6e2ba1e14f3feae1a3bc29118a37461
```

Deve responder `commit`. Se a VPS não tiver acesso ao GitHub, gere um bundle no PC e envie (troque `usuario@vps`):

```powershell
git bundle create "$env:TEMP\salmo23-rc2.bundle" cb462460d66cd960797053febf2e05d6b2f34694..refs/tags/hml-commercial-rc2-3cb6d33
```

```powershell
scp "$env:TEMP\salmo23-rc2.bundle" usuario@vps:/tmp/
```

```bash
cd /opt/koinon/app && git fetch /tmp/salmo23-rc2.bundle refs/tags/hml-commercial-rc2-3cb6d33 && git cat-file -t 3cb6d330b6e2ba1e14f3feae1a3bc29118a37461
```

## 4. VPS: backup, prova de restauração e ensaio das migrations

`deploy/production/rc2-backup-rehearsal.sh`:

1. mostra o ref do projeto de `production.env` e exige que você o digite; recusa host ou usuário de outro projeto e, antes do dump, confere o emissor gravado no banco;
2. gera o dump (`public`, `auth`, `koinon_private`, `koinon_whatsapp`, `supabase_migrations`) e para se houver escrita durante o backup;
3. restaura numa cópia sem rede, parando no primeiro erro do `pg_restore`;
4. compara conteúdo de cada tabela, funções, políticas, RLS, gatilhos, restrições, índices, permissões e identidades;
5. aplica as 15 migrations **na cópia** e confere que o conteúdo anterior não mudou.

Na produção ele só lê. Os arquivos ficam em pasta `700` de root; a senha e a cópia são apagadas ao sair.

**Provado no CI `48966066672`** (inclui origem 17.12 com `pg_attver`, retomada e recusa de dump adulterado; a primeira versão no CI `48963511059`) contra um banco sintético no schema de produção (84 tabelas, 180 funções, 41 políticas iguais; 15 migrations aplicadas). Não exercitado: as perguntas de identidade do modo produção e um Supabase hospedado real, onde uma diferença pode parar o script (envie a saída; não há senha nela).

```bash
cd /opt/koinon/app && git fetch origin docs/rc2-go-live && git show FETCH_HEAD:deploy/production/rc2-backup-rehearsal.sh > /tmp/rc2-backup.sh && sudo bash /tmp/rc2-backup.sh
```

**Retomar um ensaio que parou depois do dump** (valida o checksum, não conecta à produção, não altera a pasta original):

```bash
sudo bash /tmp/rc2-backup.sh --retomar /srv/backups/salmo23/pre-rc2-<data>
```

A cópia usa `supabase/postgres:17.12.0.006`: o PostgreSQL 17.12 grava a opção de coluna `pg_attver`, que o 17.11 recusa (falha vista na produção em 12/12).

Só siga com `ENSAIO APROVADO`. Na saída do passo 1/5, `igrejas` não pode representar clientes reais.

**Fora do dump:** arquivos do Storage (o app não usa), configurações do painel (Auth, SMTP, templates, chaves) e senhas de papéis. Antes da migration, confira também em Database > Backups se o plano tem backup do próprio Supabase.

```bash
cp -a /opt/koinon/config "/opt/koinon/config.bak-$(date -u +%Y%m%d%H%M)" && chmod 700 /opt/koinon/config.bak-*
```

## 5. Migrations no Supabase de produção

**5.1 SQL Editor do projeto de produção** (o script do bloco 4 já mostra o emissor):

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

## 7. VPS: deploy

A configuração já está correta (inspeção de 12/12).

```bash
cd /opt/koinon/app && (umask 022; ./scripts/deploy/update.sh 3cb6d330b6e2ba1e14f3feae1a3bc29118a37461)
```

O script valida a configuração, constrói, verifica segredos nas imagens, sobe, testa a saúde e volta sozinho à imagem anterior se falhar.

```bash
cd /opt/koinon/app && ./scripts/deploy/status.sh && ./scripts/deploy/check-network-isolation.sh && sudo docker compose ls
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

**App** (volta às imagens `cb462460d66c`):

```bash
cd /opt/koinon/app && ./scripts/deploy/rollback.sh cb462460d66cd960797053febf2e05d6b2f34694
```

**Banco: não volta junto.** Não há `down`.

- **O que a leitura das 15 migrations mostra:** não removem nem renomeiam tabela, coluna ou função que já existia; as colunas novas em tabelas existentes aceitam nulo; não há carga nem reescrita de dados na aplicação; as restrições trocadas só ampliam os valores aceitos.
- **Mudanças de comportamento que afetam a versão antiga:** ativar uma igreja passa a exigir Pix confirmado (a tela antiga não registra Pix); automações removidas na versão nova não podem ser editadas; publicar uma versão legal bloqueia quem não aceitou, e a versão antiga não tem a tela de aceite (**não publique** antes de encerrar a janela de rollback).
- **Testado no CI `48963511059`** (branch `launch/rollback-compat-cb46246`, dados sintéticos): banco populado no schema antigo, depois as 15 migrations, e então a versão `cb46246` passou nos 15 testes autenticados de interface e nas 3 provas de concorrência. **Não coberto:** telas de `/platform` além do que esses testes usam, login e e-mail no Supabase hospedado, e dados reais.
- **Falha no meio do `db push`:** cada arquivo é uma transação; os anteriores ficam aplicados. Não repita às cegas: envie o erro e `supabase migration list`. O app antigo continua no ar.
- **Restaurar o backup** no Supabase hospedado é operação manual, perde o que foi escrito depois e não foi ensaiada contra o projeto real (a restauração só é provada na cópia descartável). Último recurso.

## 11. Antes de operar com clientes reais (não bloqueia a demonstração)

| Requisito | Situação |
|---|---|
| Termos e privacidade revisados e publicados | Hoje são minutas sem vigência (`docs/legal/02-pendencias-aprovacao-juridica.md`); sem versão publicada nenhum aceite é exigido |
| Backup diário, cópia externa e restauração ensaiada | Falta: `backup-db.sh` omite `koinon_private` e passa a URL em `PGDATABASE`; corrigir e agendar |
| Ensaio de rollback com o banco | Não feito |
| MFA para administradores | O app não tem |
| Monitoramento e alerta de queda | Falta |
| Entregabilidade de e-mail e limites contra abuso no cadastro (sem CAPTCHA) | Verificar |
| 4 vulnerabilidades altas na cadeia Firebase (`docs/reviews/px-06-npm-audit.md`) | Abertas; Firebase segue desligado |
| WhatsApp oficial (webhook, canal por igreja) | Desligado; runbook `commercial-launch-03-runbook.md` §4 e §5 |
| IP fixo, capacidade da VPS e plano do Supabase | Confirmar |
| Canal comercial na landing (`NEXT_PUBLIC_SALMO23_CONTACT_URL`) | O build de produção não recebe a variável; o botão leva à demonstração |
