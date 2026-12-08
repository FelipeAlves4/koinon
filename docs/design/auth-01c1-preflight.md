# AUTH-01C.1 · Preflight de segurança e homologação

Estado em 2026-12-08: **preparado e testado em ambiente controlado. Firebase operacional continua desativado.** Nada remoto, na VPS ou na Vercel foi alterado. Não houve autenticação real nem emulador.

## 1. Revogação e tokens já emitidos

A migration `20261209120000_auth_01c1_session_revocation.sql` faz o resolvedor SQL exigir, para Firebase, `auth_time` dentro de `identity_issuers.max_session_age` (padrão 12 h) e posterior a `identity_links.tokens_valid_after`. Vale também para a Data API direta, sem passar por Next ou Flask.

| Evento | Next e Flask | Data API direta com token já emitido |
| --- | --- | --- |
| "Sair de todos os dispositivos" ou `flask identity revoke-sessions` | negado | **negado** (corte por link) |
| `revoke-firebase`, `deactivate`, desvínculo | negado | **negado** (link deixa de resolver) |
| Emissor Firebase `enabled=false` | negado | **negado** |
| Idade máxima | negado | **negado** |
| "Sair deste dispositivo" | cookie e SDK locais apagados | **aceito até o `exp`** (até 1 h) por quem já tiver copiado o token |
| Revogação, troca de senha ou desativação **só no console Firebase** | negado na próxima requisição | **aceito até o `exp`**: não há sincronização com o banco |

- Para cortar na hora, use o CLI do operador além do console.
- O corte compara `auth_time` (relógio do Google, segundos) com o relógio do banco; desvios de relógio deslocam a fronteira.
- `max_session_age` no banco e `KOINON_FIREBASE_SESSION_MAX_AGE_SECONDS` no Flask precisam ser iguais.
- A sessão Supabase não mudou no resolvedor.

## 2. Logout

- **Sair deste dispositivo**: apaga o cookie, desliga o SDK Firebase (todas as abas do navegador) ou usa `scope: local` no Supabase. Antes, o logout Supabase era global por padrão; esse comportamento agora é o segundo botão.
- **Sair de todos os dispositivos**: Firebase grava o corte no banco e revoga os refresh tokens; Supabase usa `scope: global`. Se falhar (rede, Admin), o dispositivo sai mesmo assim e a tela de login avisa. No Supabase, access tokens já emitidos continuam válidos até expirar.
- Um marcador de saída impede que uma aba antiga renove a sessão encerrada. Trocar de provedor mantém um só ativo.
- Corrida encontrada pela CI: uma renovação em andamento regravava o cookie após o logout. A renovação não reescreve mais um token igual, e a tela de saída apaga o cookie de novo. Resta uma janela estreita se um token **novo** estiver sendo gravado no instante do logout; a próxima página protegida o apaga, porque o SDK já saiu.

## 3. Testes de interface

`npx playwright test -c playwright.firebase.config.ts` (desktop e mobile). **Firebase, Flask e Supabase são mocks**; Google e Facebook só têm a presença do botão verificada. Capturas em `docs/evidence/auth-01c1/`, com sufixo `-mock` e faixa visível; para regravar, `KOINON_EVIDENCE=1`. Os testes acharam e foi corrigido um corte de botões no mobile (login, acesso pendente e conta).

## 4. Infraestrutura

- `docker-compose.firebase.example.yml` agora é um override do compose **de produção** (o anterior mirava o de desenvolvimento). Sem rede nova: `api` já tem `egress` (Firebase, Supabase, PostgreSQL) e `services` (Redis). Só o Caddy publica portas.
- Corrigido: o build de produção não recebia `NEXT_PUBLIC_FIREBASE_AUTH_PROVIDERS`.
- `check-config.sh` mantém Firebase desligado por padrão; `KOINON_FIREBASE_HOMOLOGATION=true` exige o conjunto completo e coerente e inclui o override.
- Em staging/produção o Flask recusa DSN do broker sem `sslmode=verify-full|verify-ca`; o deploy exige `verify-full` com a CA montada.
- Next → Flask é HTTP na rede Docker interna `frontend_api`. Não separar esses serviços em hosts diferentes sem TLS.
- `KOINON_TRUSTED_PROXY_COUNT=1` supõe só o Caddy na frente. Com CDN ou outro proxy, revisar.
- `scripts/deploy/tests/test-firebase-compose.sh` roda no job `infrastructure` com valores sintéticos. Não há Docker local.

## 5. Migrations e rollback

A migration `20261208165500_auth_01c1_issuer_precondition.sql` interrompe o `db push` **antes** de a RLS passar ao resolvedor canônico se há contas e nenhum emissor Supabase habilitado. `supabase/tests/rollout_simulation.sh` ensaia no CI: banco anterior, parada na guarda, emissor, login Supabase, ativação, desativação e acesso por UUID como na versão antiga da aplicação.

Limites do rollback:

- Desligar Firebase **não desfaz o schema**; não há migration reversa. Restaurar backup perde o que foi escrito depois.
- Identidades criadas só pelo Firebase (sem `auth.users`) ficam sem acesso com Firebase desligado, e a aplicação antiga não as reconhece.
- As FKs passaram a apontar para a identidade canônica; o ensaio cobre leitura por UUID, não todas as escritas da versão antiga. Validar na homologação.
- Um banco hospedado que já tivesse migrations posteriores a `20261208165500` precisaria de `db push --include-all`. Nenhum tem, pelo registro atual.

## 6. Desempenho

- Cada requisição de servidor com sessão Firebase faz **uma** verificação no Flask (um `get_user` no Admin), memorizada só dentro da requisição. Login e renovação também fazem uma.
- Chamadas do Next ao Flask para IA e visitantes verificam de novo no Flask (fronteira própria).
- Não há cache entre requisições, para não atrasar a revogação.
- Medição: o log de auditoria registra `identity_<operação>_<resultado> duration_ms=N`. Na homologação, coletar p50 e p95 de `session`, contar chamadas por página e comparar com a cota no console (Identity Toolkit API → Quotas). Definir o limite aceitável antes de medir.

## 7. Guia AUTH-01C.2

**[H]** exige pessoa; **[A]** pode ser automatizado depois de autorizado. Nenhum segredo no repositório ou no chat.

Custo (conferido em 2026-12-08, confirmar nas páginas antes de ativar): Firebase Auth com Google, Facebook e e-mail cabe no plano Spark, sem cartão ([preços](https://firebase.google.com/pricing)); telefone é pago e fica fora. O Supabase cobra [MAU de Third-Party Auth](https://supabase.com/docs/guides/platform/manage-your-usage/monthly-active-users-third-party) acima da cota do plano. Não habilitar Identity Platform nem Blaze.

1. [H] Homologação separada de produção (projetos Firebase e Supabase próprios). Fazer backup do banco.
2. [H] Firebase Console: anotar o Project ID; habilitar só Google, Facebook (App ID/secret da Meta) e e-mail/senha; restringir authorized domains; ativar proteção contra enumeração e política de senha.
3. [H] Service account dedicada, com papel personalizado contendo `firebaseauth.users.get` e `firebaseauth.users.update` (o Flask lê a conta, grava a claim `role` e revoga sessões). Se não bastar no teste, usar `roles/firebaseauth.admin`. Chave fora do repositório.
4. [H] Supabase → Authentication → Third-Party Auth → Firebase, com o mesmo Project ID ([guia](https://supabase.com/docs/guides/auth/third-party/firebase-auth)).
5. [A] Aplicar migrations até a guarda: `supabase db push` vai parar com `AUTH-01C: configure the Supabase issuer`. É o esperado.
6. [H] **Emissor Supabase**: `insert into koinon_private.identity_issuers(provider, issuer, audience, enabled) values ('supabase', 'https://<ref>.supabase.co/auth/v1', 'authenticated', true);`
7. [A] `supabase db push` até o fim. Testar login Supabase **antes** de seguir.
8. [H] Broker: `create role <login> login nosuperuser nobypassrls password '<segredo>'; grant koinon_identity_broker to <login>;`
9. [H] Emissor Firebase desabilitado: `... values ('firebase', 'https://securetoken.google.com/<projeto>', '<projeto>', false);`
10. [H] VPS: diretório `0700` fora do repositório com a chave e a CA do banco (`0444`); preencher os `.env` (`0600`) conforme `deploy/env/*.example`, com `KOINON_FIREBASE_HOMOLOGATION=true`, as três flags e `KOINON_FIREBASE_ADMIN_ENABLED=true`. A DSN do broker termina em `?sslmode=verify-full&sslrootcert=/run/secrets/db_ca`.
11. [A] `scripts/deploy/check-config.sh`, `build.sh`, `start.sh`, `check-network-isolation.sh`, `check-image-secrets.sh`.
12. [H] Por último: `update koinon_private.identity_issuers set enabled = true where provider = 'firebase';`
13. [H] Testes reais com contas sintéticas:
    - cada provedor, verificação de e-mail, recuperação;
    - pendente → membership → acesso; dois tenants; gestor, colaborador, administrador;
    - reload, aba parada mais de 1 h, idade máxima, os dois logouts em dois dispositivos;
    - Data API direta com token copiado: antes e depois do logout global, `revoke-sessions` e revogação só no console;
    - vínculo, conflito, replay, desvínculo; CSRF de outra origem; limite de taxa pelo IP real;
    - People, Care, Flow e Connect; logs sem tokens; latência e cota.

**Rollback:** (1) `enabled=false` no emissor Firebase; (2) flags `false`, `KOINON_FIREBASE_HOMOLOGATION=false`, rebuild do Next e reinício; (3) com suspeita, revogar a chave e o login do broker. As migrations ficam.

## Bloqueios reais para a 01C.2

Operador humano para os passos [H]; projetos de homologação; app da Meta se o Facebook for testado; domínio com HTTPS (o OAuth não é homologável só por túnel sem domínio autorizado).
