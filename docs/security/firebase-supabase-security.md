# AUTH-01 · Auditoria de segurança Firebase/Supabase

AUTH-01B.1: as migrations canônicas usam issuer/audience exatos e vínculo/identidade ativos. A verificação criptográfica ocorre no gateway Supabase ou no Admin SDK Flask, não no SQL com claims injetadas. Nenhum issuer Firebase é habilitado; provisionamento, vínculo e sessão operacional Firebase permanecem bloqueados. Ver [matriz e riscos](../design/auth-01b-implementation.md).

Data: 2026-12-08. Escopo: código e migrations da branch `codex/koinon-product-evolution`, referência `bd560c56`.

## Dependências encontradas

- `src/lib/firebase/client.ts` e `src/components/firebase-auth-panel.tsx`: SDK Client, Google/Facebook/e-mail, recuperação e verificação; página experimental sem sessão operacional.
- `src/lib/supabase/server.ts`, `src/lib/supabase/proxy.ts`, `src/proxy.ts`, `src/app/login/actions.ts`: cookies SSR, renovação Supabase, login/logout e proteção de rota.
- `src/lib/pilot-auth.ts`, `src/lib/area-data.ts`, `src/components/area-shell.tsx`, `src/app/platform`, ações de `src/app/area`: `getUser().id` UUID, memberships e administração.
- `src/app/api/v1/connect/organizations/[organizationId]/visitors/month/route.ts`: BFF encaminha `getSession().access_token` ao Flask; o Flask valida JWKS e faz consultas REST com JWT do usuário.
- `backend/app/infrastructure/auth.py`: validador Firebase RS256/issuer/audience/exp existente, agora exige `auth_time` e `role: authenticated`; o provider operacional continua Supabase.
- As 12 migrations existentes contêm `auth.uid()` em políticas/RPCs; FKs `auth.users` existem em memberships, administradores, auditoria, Care, People, Connect e Flow. `journeys.assigned_user_id` referencia membership composta. Não é seguro substituir somente a função central.
- `supabase/config.toml` e scripts Docker/VPS mantêm Firebase desativado por padrão. Não há Firebase Admin SDK ativo nem serviço de revogação.

## Ameaças e controles

| Risco | Controle atual/necessário |
| --- | --- |
| UID Firebase com formato de UUID reivindica conta Supabase | Resolver 01A testa emissor Supabase antes de converter subject; operação Firebase bloqueada até migração completa |
| Projeto Firebase estranho ou token forjado | Validador Flask fixa RS256, certificado, issuer, audience, expiração, subject, auth_time e role; testes simulados cobrem negativos; gateway Supabase e integração real ainda precisam de prova |
| Claim `role` usada como admin | Papéis Koinon ficam em memberships/platform_administrators; token com `service_role` é rejeitado no validador Firebase |
| Link duplicado ou por e-mail | Chaves únicas no registro privado; sem endpoint público de associação; política de associação verificada pendente |
| Revogação não imediata na Data API | ID token é curto; checagem administrativa/revogação e política de janela máxima pendentes em 01B/01C |
| Firebase externo em Supabase self-hosted | Antes de ativar: políticas **restritivas** de issuer/audience em todas as tabelas expostas, Storage e Realtime, além das políticas de tenant |

Os testes de Flask usam chaves sintéticas; não provam integração real. O SQL 01A testa resolução e unicidade em Supabase descartável no CI. Não há teste local de banco nesta estação sem Docker. Firebase Emulator não será aceito em produção.

## Fontes oficiais consultadas

- [Supabase Third-Party Firebase Auth](https://supabase.com/docs/guides/auth/third-party/firebase-auth), atualizado em 2026-11-25: `accessToken`, claim role, configuração CLI e política restritiva.
- [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security): políticas e papel `authenticated`.
- [Firebase custom claims](https://firebase.google.com/docs/auth/admin/custom-claims): claims são atribuídas por ambiente confiável e podem substituir claims anteriores.
- [Firebase verify ID tokens](https://firebase.google.com/docs/auth/admin/verify-id-tokens): servidor deve verificar integridade/autenticidade.
- [Firebase session cookies](https://firebase.google.com/docs/auth/admin/manage-cookies): CSRF, cookie seguro, expiração de 5 minutos a 2 semanas.
- [Firebase sessions](https://firebase.google.com/docs/auth/admin/manage-sessions): ID tokens de cerca de uma hora, renovação/revogação.
- [Supabase changelog](https://supabase.com/changelog.md): Third-Party Firebase GA em fevereiro de 2025; cota revisada em março de 2025.
