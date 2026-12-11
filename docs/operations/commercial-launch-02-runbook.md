# COMMERCIAL LAUNCH 02 · Roteiro operacional (salmo23.tech)

Escrito em 11/12/2026. **Nada aqui foi executado**: o Claude não tocou VPS, produção, DNS, Supabase remoto nem contratou serviço. Cada comando é do operador. Nunca cole segredos em chat, issue ou commit.

## 0. Decisão que define o resto: onde roda o quê?

O repositório só prova dois cenários e nenhum menciona `salmo23.tech`: (A) Supabase hospedado + app + Flask (o `docker-compose.yml` da raiz só traz api/worker/redis/rabbitmq, com a api em `127.0.0.1:8000`); (B) a pilha **autocontida de homologação** (`deploy/homologation`, borda Tailscale, `GOTRUE_MAILER_AUTOCONFIRM=true`, sem SMTP). **A homologação não serve para o lançamento comercial**: ela confirma e-mails automaticamente e não é pública. Confirme o cenário A (ou outro) antes dos passos 1 a 4.

## 1. Domínio e HTTPS (gratuito)
1. DNS de `salmo23.tech`: `A` (e `AAAA`) para o IP de quem serve o app. Se o app roda na VPS, use `deploy/Caddyfile` com `SITE_ADDRESS=salmo23.tech` (o Caddy emite o certificado Let's Encrypt sozinho e já envia HSTS). Portas 80 e 443 abertas.
2. Defina no ambiente do app **`KOINON_APP_ORIGIN=https://salmo23.tech`** (sem barra e sem caminho). `src/lib/auth/request-guard.ts` recusa Server Actions de outra origem: sem isto, login e cadastro falham.
3. Verificação: `dig +short salmo23.tech`, `curl -sI https://salmo23.tech/login | head -5` (200 e `strict-transport-security`), `curl -sI http://salmo23.tech` (redireciona para HTTPS).

## 2. SMTP (confirmação de e-mail e recuperação de senha)
- O e-mail embutido do Supabase hospedado tem limite muito baixo e é só para testes: **não serve** para clientes. Use SMTP próprio.
- Opções com plano gratuito (confira os limites vigentes no site de cada uma): Brevo, Resend. Postfix na própria VPS é grátis, mas costuma cair em spam: não recomendado para hoje.
- No provedor: verificar o domínio e publicar **SPF, DKIM e DMARC** no DNS do `salmo23.tech`. Remetente sugerido `no-reply@salmo23.tech`.
- Supabase Dashboard > Authentication > SMTP Settings: host, porta (465 ou 587), usuário, senha de API do provedor, remetente. Testar com um envio real para uma caixa sua.
- Authentication > Email Templates: textos em português (Confirm signup, Reset password).

## 3. Supabase Auth: configuração segura (Dashboard > Authentication)
- URL Configuration: **Site URL** `https://salmo23.tech`; **Redirect URLs** só `https://salmo23.tech/**`. Remover `localhost` e curingas de terceiros.
- Sign In / Providers > Email: **Confirm email = LIGADO** (o aceite do convite exige `email_confirmed_at`; sem isso ninguém vincula). Senha mínima 10. **Anonymous sign-ins = desligado.** Google e demais provedores = desligados.
- Rate Limits: manter os padrões ou reduzir (cadastro e envio de e-mail por hora).
- Não há CAPTCHA no cadastro (exigiria código novo; congelado). Risco aceito para o piloto: cadastro cria conta sem acesso a dado algum.
- Chaves: só a publishable/anon no app; `service_role` nunca no navegador nem no frontend.

## 4. Aplicação segura das migrations
Pendentes no destino (confira com `supabase migration list`): `20261219120000_whatsapp_cloud_channel`, `20261220120000_legal_01_…`, `20261221120000_commercial_launch_01` (+ as anteriores que faltarem).
1. **Antes**: `ls supabase/migrations | cut -c1-14 | sort | uniq -d` deve sair **vazio**. Hoje há colisão conhecida `20261217120000` entre a PX 06 e a ME 01 do Codex (`homologation-incremental-update.md` §5): renumera-se a que ainda não foi aplicada. **Bloqueia o merge conjunto.**
2. Backup (seção 5) e `restore-check` antes.
3. `supabase link --project-ref <ref>` (pede o token de acesso; não o cole em chat), depois `supabase db push --dry-run` e conferir que só as 3 esperadas aparecem. Só então `supabase db push`.
4. Depois: rodar os testes de sanidade da seção 7 (passos 1 a 5). Rollback = restaurar o backup (migrations aditivas, sem `down`).
5. Com `legal_document_versions` vazia ninguém é exigido; publicar versão só com aprovação jurídica.

## 5. Backup e restauração (gratuito, na VPS)
- Banco hospedado: `pg_dump -Fc "$DB_URL" -f /srv/backups/salmo23-$(date -u +%Y%m%dT%H%M%SZ).dump` (a `DB_URL` fica em arquivo `chmod 600`, nunca em argumento visível). `chmod 700` na pasta, `sha256sum` do arquivo, cópia fora da VPS (seu computador). Rotina: `cron` diário, reter 14.
- Prova de restauração: subir um Postgres descartável (`docker run --rm -e POSTGRES_PASSWORD=… postgres:17`) e `pg_restore --no-owner -d …`; contar tabelas e linhas de `organizations` e `organization_memberships`.
- Na pilha de homologação os equivalentes prontos são `deploy/homologation/backup.sh`, `restore-check.sh` e `restore.sh`.
- Plano gratuito do Supabase não garante backup diário: não conte com ele.

## 6. WhatsApp Cloud: webhook permanente e configuração por igreja
**Webhook.** A Meta chama `GET` (desafio) e `POST` (eventos, assinatura `X-Hub-Signature-256`) em `https://salmo23.tech/api/v1/communication/whatsapp/cloud/webhook`. **Hoje o `deploy/Caddyfile` só encaminha para o frontend e a api está em loopback**: falta uma rota de **exatamente** esse caminho (GET e POST, corpo ≤ 1 MB) para `api:8000`, no modelo de `deploy/homologation/wa-meta/Caddyfile`. Isto é mudança de infraestrutura: **não feita; aguarda autorização.**
Variáveis da api (arquivo de ambiente, `chmod 600`): `KOINON_WHATSAPP_CONNECTIONS_PROVIDER=cloud`, `KOINON_WHATSAPP_CLOUD_ENABLED=true`, App Secret e token de verificação (≥ 16 caracteres, diferente do App Secret), chave de cifra de credenciais. Nomes exatos e geração: `docs/operations/wa02-meta-cloud-demo.md` e `deploy/homologation/env/wa-meta.env.example`. Na Meta: URL do webhook, token de verificação, assinar o campo `messages`.
**Por igreja** (hoje assistido pelo operador, não há autoatendimento): (1) a igreja entrega WABA id, phone number id e modelo aprovado; (2) o operador registra o número com `wa-meta.sh operator connect --organization <uuid> --waba … --phone-number-id …` (papel efêmero, token pedido escondido); (3) registra o modelo (`operator template`); (4) o gestor cria a conexão na Central; (5) estado real aparece em `/platform/igrejas/<id>`. **Esse script existe só para o projeto de homologação (`koinon-hml`)**: para o destino comercial é preciso adaptá-lo ou executar as funções `koinon_whatsapp.operator_*` por psql com papel próprio (decisão do operador). Evolution fica desligada.

## 7. Roteiro executável da primeira igreja (ambiente de destino)
| # | Ação | Esperado | Depende de |
|---|---|---|---|
| 1 | Admin global em `/login` > `/platform/igrejas/nova`: nome, e-mail do responsável, plano | Igreja **Pendente** | admin global criado; migrations aplicadas |
| 2 | Na página da igreja, "Contrato e Pix": plano e valor > Registrar | "Aguardando a confirmação do Pix" | migration `…221…` |
| 3 | Receber o Pix fora do sistema; informar a referência > Confirmar Pix | "Pix confirmado" | — |
| 4 | Situação > Ativa | "Situação atualizada" (sem Pix confirmado: recusa) | passo 3 |
| 5 | "Convite do gestor": e-mail do gestor > Criar; copiar o link (vale 72 h, aparece uma vez) | link `https://salmo23.tech/convite/…` | `KOINON_APP_ORIGIN` |
| 6 | Gestor abre o link > "Criar conta" (mínimo 10 caracteres) | tela "enviamos as instruções" | Confirm email ligado |
| 7 | Gestor abre o e-mail e confirma | conta confirmada | **SMTP** |
| 8 | Gestor entra (o link "entre na sua conta" mantém o convite) > "Aceitar convite" | `/area` (e `/aceite` se houver documento legal publicado) | igreja **Ativa** (passo 4) |
| 9 | Gestor vê só a própria igreja; outro gestor não a vê | isolamento por RLS | — |
| 10 | Admin: "WhatsApp oficial" + operador (seção 6) | estado real do canal "Conectado" (não simulado) | webhook público, Meta, operador |
Se o gestor confirmar o e-mail em outro aparelho, basta reabrir o link do convite depois de entrar.

## 8. Monitoramento básico (gratuito)
- Externo: UptimeRobot (gratuito, intervalo de 5 min) em `https://salmo23.tech/login` e, se existir rota de saúde da api exposta, nela; alerta por e-mail.
- Na VPS: `cron` a cada 5 min com `curl -fsS -m 10 https://salmo23.tech/login >/dev/null || echo falha | mail …` (ou webhook do seu mensageiro); `docker compose ps` e `docker stats --no-stream` quando investigar; espaço em disco (`df -h`) e vencimento do certificado (`echo | openssl s_client -connect salmo23.tech:443 2>/dev/null | openssl x509 -noout -enddate`).
- Logs: `docker compose logs --since 1h api worker`. O Caddy do webhook não deve registrar acesso (o desafio leva o token na URL).

## 9. Bloqueadores reais (ordem de impacto)
1. **Destino indefinido** (seção 0) e o **DNS/HTTPS** de `salmo23.tech` não configurados.
2. **SMTP inexistente** + confirmação de e-mail ligada: sem eles os passos 6 a 8 não funcionam. A homologação tem autoconfirmação ligada, então **não valida** esse trecho.
3. **Recuperação de senha não existe no app** (não há tela de "esqueci a senha" nem rota que trate o link de redefinição; só há o componente do Firebase). Sem decisão de escopo, o piloto depende do operador redefinir senhas pelo Dashboard. Implementar é funcionalidade nova: **precisa de autorização**.
4. **Webhook público**: falta a rota no Caddy de produção, as variáveis da Meta na api e o provedor `cloud` ligado. Aguarda autorização de mudança de infraestrutura.
5. **Registro do número por igreja** só tem ferramenta para a homologação.
6. **Migrations** `…219…`, `…220…`, `…221…` não aplicadas; **colisão de versão `20261217120000`** com a ME 01 impede o merge com o Codex.
7. **Documentos legais**: nenhuma versão publicada (aguarda aprovação jurídica); pendências em `docs/legal/02-…`.
8. Google: desligado (exige AUTH-01C.2). Evolution: desligada. Sem CAPTCHA no cadastro.
9. Prova SQL e Playwright autenticado dependem do `auth-stack-smoke` (último run consultado ainda em andamento).
