# AUTH-01B.3 · Sessões e integração da aplicação

Estado em 2026-12-08: **implementado e testado em ambiente controlado. Firebase operacional continua desativado.** Nenhum serviço remoto, projeto Firebase, VPS ou Vercel foi alterado. Não houve autenticação Firebase real nem emulador: isso é AUTH-01C.

## Estratégia de sessão

Restrição estrutural: a Data API só aceita o **ID token** Firebase (1 h). O session cookie do Firebase não serve como Bearer, e o servidor não deve guardar refresh token. Solução adotada, sem JWT próprio, sem sessão Supabase fabricada e sem `service_role`:

| Etapa | Comportamento |
| --- | --- |
| Login | SDK no navegador (popup ou e-mail/senha) → `POST /api/auth/firebase/session` → Flask verifica assinatura, conta, revogação, idade e e-mail → Next resolve o UUID com `public.current_identity_id()` usando o token do usuário → só então grava o cookie |
| Primeiro acesso | `provision_required` → broker cria identidade **sem membership** → claim `role: authenticated` → navegador força renovação e repete |
| Cookie | `__Host-koinon-fb` (`koinon-fb` fora de produção): ID token, `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, vida igual à do token |
| SSR e consultas | `createClient()` usa o token do cookie em modo `accessToken`, depois da verificação no servidor. Se falhar, o cliente fica anônimo e a RLS nega |
| Proxy | Só triagem (presença e `exp`). Autorização é do servidor e da RLS |
| Renovação | `FirebaseSessionSync` em `/area` e `/platform` renova perto da expiração e reenvia o token |
| Reload ou aba parada | Cookie expirado → `/login?error=expired&next=…` → se o SDK ainda tem sessão, retoma sozinho |
| Idade máxima | 12 h desde o login real (`auth_time`), configurável. Depois, novo login |
| Logout | Flask revoga os refresh tokens (**todos os dispositivos**), apaga o cookie e o SDK local sai. Se a revogação falhar, o cookie é apagado mesmo assim |
| Sem membership | Tela "Acesso pendente" com o UUID, para o administrador vincular em `/platform/acessos` |

Limitação aceita: o servidor não renova a sessão Firebase sozinho. Não há trabalho em segundo plano em nome de um usuário Firebase.

### Um provedor por vez

Login Firebase encerra a sessão Supabase local; login Supabase apaga o cookie Firebase. Com cookie Firebase presente, uma sessão inválida **não** cai para outra conta. Uma aba antiga não substitui um login Supabase mais novo (`session_replaced`). Com as flags desligadas, o cookie é ignorado e o fluxo Supabase é o de antes.

### Revogação e tokens já emitidos

| Evento | Next e Flask | Data API direta com token já emitido |
| --- | --- | --- |
| `flask identity revoke-firebase` ou `deactivate`, ou desvínculo | negado na próxima requisição | **negado na hora**: o link no registro deixa de resolver |
| Logout, troca de senha, revogação só no console Firebase | negado na próxima requisição | **aceito até o `exp`** (até 1 h) |
| Conta desabilitada só no console Firebase | negado na próxima requisição | aceito até o `exp` |
| Idade máxima de 12 h | negado | não se aplica à Data API |

Para cortar acesso imediatamente, use o CLI do operador, não apenas o console Firebase. Fechar a janela restante exigiria um `valid_after` por link no banco; fica como decisão de AUTH-01C.

## Implementação

| Camada | O que mudou |
| --- | --- |
| Admin SDK | `infrastructure/firebase_admin_adapter.py`: estado da conta, claim preservando as demais, revogação. Uma claim `role` alheia nunca é sobrescrita. Exige `KOINON_FIREBASE_ADMIN_ENABLED=true` e arquivo de credencial do mesmo projeto; senão, 503. Sem Cloud Functions nem Blaze |
| Flask | `verify_session`/`revoke_sessions`, rotas `/api/v1/identity/firebase/session[/revoke]`, rotas operacionais aceitam Firebase com o UUID canônico, limitação de taxa |
| Banco | `20261208210000_auth_01b3_session_identity.sql`: `public.current_identity_id()`, só para `authenticated` |
| Next | `lib/auth/*`, rotas `/api/auth/firebase/{session,link}`, `getSessionUser()` no lugar de `auth.getUser()` (área, administração, Care, Connect, WhatsApp, BFF de visitantes) |
| Interface | Login só com os provedores listados em `NEXT_PUBLIC_FIREBASE_AUTH_PROVIDERS`; recuperação, verificação de e-mail, retomada de sessão, acesso pendente, `/area/conta` para vínculo e desvínculo. Apple fora do escopo |

O broker continua restrito a operações de identidade. Auditoria operacional segue nas funções SQL, já com o UUID canônico.

## Proteções

- **CSRF**: rotas com cookie exigem `Origin` igual a `KOINON_APP_ORIGIN` (ou ao `Host`), `Sec-Fetch-Site` compatível e JSON. Server Actions usam a checagem do Next.
- **Fixation e replay**: o cookie só é gravado após verificação no servidor; o desafio de vínculo segue de uso único. Um ID token roubado vale no máximo até o `exp`.
- **Rate limit**: 30 operações de identidade por IP a cada 10 min e 5 provisionamentos por conta por hora, em Redis. Fora de desenvolvimento e teste, sem Redis as operações falham fechadas. A verificação de sessão não é limitada por IP.
- **Proxies**: `X-Forwarded-For` só é considerado com `KOINON_TRUSTED_PROXY_COUNT` > 0. Sem isso, as operações vindas do Next compartilham o mesmo balde (restritivo).
- **Vazamento**: tokens não vão para LocalStorage do Koinon, URL ou log; respostas `no-store`. O SDK Firebase mantém sua persistência padrão (IndexedDB), exposta a XSS como em qualquer SPA.
- **E-mail**: contas de senha precisam de e-mail verificado. E-mail nunca identifica nem vincula contas; não há merge.

## Testes

| Tipo | Cobertura | Resultado local |
| --- | --- | --- |
| Mocks (Vitest) | login, renovação, reload/triagem, revogação, CSRF, troca de provedor, flag desligada; Connect BFF → Flask sintético | 79 aprovados |
| Tokens sintéticos e fakes (Pytest) | sessão, idade, revogação, adapter Admin, rate limit, rotas operacionais com UUID canônico | 79 aprovados, 4 pulados |
| Estático | `typecheck`, `lint`, `next build`, `ruff`, `mypy` | aprovados |
| Banco (claims injetadas) | `supabase/tests/auth_01b3_session.sql`: dois tenants, gestor, colaborador, administrador, sem membership, desativado, revogado | só no CI |
| Emulador Firebase | nenhum | — |
| Autenticação real | nenhuma | AUTH-01C |

Regressões People, Care e Flow: suítes Vitest existentes e o Playwright autenticado (Supabase) do CI. As telas novas não têm teste de navegador nem revisão visual.

## Checklist AUTH-01C

Executar em homologação, com operador humano. Não registrar segredos no repositório.

**Firebase**
- [ ] Confirmar o Project ID real; manter o plano Spark.
- [ ] Habilitar só os provedores desejados (Google, Facebook com app ID/secret no console, e-mail/senha) e listar os mesmos em `NEXT_PUBLIC_FIREBASE_AUTH_PROVIDERS`.
- [ ] Authorized domains: apenas os da homologação. Ativar proteção contra enumeração de e-mail e política de senha.
- [ ] Criar service account só com papel de administração de usuários do Auth (`roles/firebaseauth.admin`). Gerar a chave, guardar fora do repositório (leitura só para o usuário do deploy) e definir rotação.

**Banco**
- [ ] Backup. Aplicar as migrations pendentes, nesta ordem, terminando em `20261208210000`.
- [ ] Criar o login do broker: `create role <login> login nosuperuser nobypassrls password '…'; grant koinon_identity_broker to <login>;`
- [ ] Registrar emissores em `koinon_private.identity_issuers`: Supabase habilitado; Firebase (`https://securetoken.google.com/<projeto>`, audiência = projeto) com `enabled=false`.
- [ ] Configurar o Third-Party Auth Firebase no Supabase e restringir ao projeto (revisar a recomendação oficial de política restritiva por `iss`/`aud`).

**Aplicação e VPS**
- [ ] Flask: `FIREBASE_PROJECT_ID`, `KOINON_IDENTITY_BROKER_DATABASE_URL` (com TLS), `REDIS_URL`, e o override `docker-compose.firebase.example.yml` revisado (a rede base não tem saída externa).
- [ ] Next: `BACKEND_API_BASE_URL` (rede privada ou TLS: tokens trafegam nele), `KOINON_APP_ORIGIN`, `KOINON_TRUSTED_PROXY_COUNT` conforme o proxy; `NEXT_PUBLIC_*` no build.
- [ ] Proxy reverso com HTTPS, preservando `Host` e acrescentando `X-Forwarded-For`. Não expor o Flask à internet.
- [ ] Só então: `FIREBASE_AUTH_ENABLED=true`, `NEXT_PUBLIC_FIREBASE_AUTH_ENABLED=true` e, por último, `enabled=true` no emissor Firebase.

**Testes reais (contas sintéticas)**
- [ ] Cada provedor; verificação de e-mail; recuperação de senha.
- [ ] Primeiro acesso → pendente → membership → acesso. Gestor, colaborador, administrador, dois tenants.
- [ ] Reload, aba parada por mais de 1 h, renovação, idade máxima, logout em dois dispositivos.
- [ ] `revoke-firebase` e `deactivate`; conferir a Data API direta antes e depois.
- [ ] Vínculo, conflito, replay, desvínculo. CSRF de outra origem. Limite de taxa pelo IP real.
- [ ] Connect/IA e People, Care e Flow com sessão Firebase; Storage/Realtime se usados.
- [ ] Revisar logs sem tokens; medir latência e cota da verificação por requisição.

**Rollback**
1. `enabled=false` no emissor Firebase (corta a Data API na hora).
2. `FIREBASE_AUTH_ENABLED=false` e rebuild do Next com a flag pública `false`; reiniciar.
3. Revogar a chave da service account e o login do broker se houver suspeita.
4. As migrations são aditivas e ficam. O login Supabase não depende de nada disto.

## Pendências e riscos

- Nada foi validado contra Firebase, Third-Party Auth ou VPS reais.
- Cada requisição Firebase no servidor chama Flask e Admin (sem cache, para revogar na hora).
- Janela de até 1 h na Data API direta (tabela acima).
- Retenção da auditoria de identidade continua sem política.
- O vínculo não mostra o estado atual (não há leitura de links pelo navegador).
