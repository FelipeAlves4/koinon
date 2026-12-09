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
| Logout | Atualizado na C.1: "deste dispositivo" e "de todos os dispositivos" ([preflight](auth-01c1-preflight.md)) |
| Sem membership | Tela "Acesso pendente" com o UUID, para o administrador vincular em `/platform/acessos` |

Limitação aceita: o servidor não renova a sessão Firebase sozinho. Não há trabalho em segundo plano em nome de um usuário Firebase.

### Um provedor por vez

Login Firebase encerra a sessão Supabase local; login Supabase apaga o cookie Firebase. Com cookie Firebase presente, uma sessão inválida **não** cai para outra conta. Uma aba antiga não substitui um login Supabase mais novo (`session_replaced`). Com as flags desligadas, o cookie é ignorado e o fluxo Supabase é o de antes.

### Revogação e tokens já emitidos

Substituído por [AUTH-01C.1](auth-01c1-preflight.md#1-revogação-e-tokens-já-emitidos).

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

Substituído pelo [guia da 01C.2](auth-01c1-preflight.md#7-guia-auth-01c2).

## Pendências e riscos

- Nada foi validado contra Firebase, Third-Party Auth ou VPS reais.
- Cada requisição Firebase no servidor chama Flask e Admin (sem cache, para revogar na hora).
- Janela de até 1 h na Data API direta: reduzida na C.1.
- Retenção da auditoria de identidade continua sem política.
- O vínculo não mostra o estado atual (não há leitura de links pelo navegador).
