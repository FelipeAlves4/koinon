# ADR 0006 — Firebase e autenticação

Status: **homologação controlada** · 2026-12-05

Firebase Authentication é preparado como uma segunda identidade, desativada por padrão, para homologação no projeto `koinon-projeto`. A tela experimental só é exibida quando `FIREBASE_AUTH_ENABLED=true` no servidor e `NEXT_PUBLIC_FIREBASE_AUTH_ENABLED=true` no build do frontend.

O escopo de homologação inclui Google, Facebook, e-mail/senha, recuperação de senha e verificação de e-mail. O login Apple foi explicitamente adiado: não há provedor, configuração ou botão na interface nesta fase.

Supabase Auth continua a única fonte de sessão do Koinon e a única identidade usada para autorização, RLS e isolamento multi-tenant. Uma autenticação Firebase bem-sucedida não cria sessão Supabase, não redireciona ao ambiente autenticado e não concede acesso a uma organização.

Não vinculamos contas por endereço de e-mail, inclusive quando Firebase informar que a conta existe em outro provedor. A futura associação entre `firebase_uid` e a identidade Supabase exigirá, cumulativamente: sessão Supabase válida, Firebase ID Token validado no backend (assinatura, emissor, audiência e expiração), confirmação explícita do usuário, registro auditável com unicidade e revisão específica de migração/RLS. Não há alteração de banco ou de políticas de produção nesta decisão.

## Adendo AUTH-01A · 2026-12-08

A auditoria encontrou FKs, RPCs e políticas que dependem de `auth.users` e `auth.uid()`; o UID Firebase é texto e não representa uma sessão Supabase. A decisão de transição consta na [ADR 0015](0015-canonical-identity.md). AUTH-01A adiciona apenas um registro privado de identidade e endurece a validação de token no Flask. Não altera a autoridade operacional descrita acima. O fluxo Firebase continua desativado para o workspace até AUTH-01B/01C e homologação real.

## Adendo AUTH-01B.1 · 2026-12-08

O banco passa a resolver UUIDs canônicos para issuers explicitamente habilitados e a usar esse UUID nas políticas e funções operacionais. Não há issuer Firebase habilitado, provisionamento, vínculo nem sessão Firebase SSR; portanto a sessão Supabase continua sendo a única sessão operacional. Ver [implementação AUTH-01B](../../design/auth-01b-implementation.md).
