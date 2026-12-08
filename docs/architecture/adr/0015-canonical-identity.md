# ADR 0015 — Identidade canônica para autenticação múltipla

Status: **parcial; AUTH-01A, B.1, B.2 e B.3 implementadas localmente; 01C pendente** · 2026-12-08

## Contexto

`auth.uid()` converte `sub` em UUID. Firebase usa UID textual; um UID com formato UUID tampouco prova posse de uma conta Supabase. Memberships, administradores, trilhas de auditoria e responsáveis referenciam `auth.users` ou `organization_memberships`. A sessão SSR e o BFF → Flask assumem o JWT Supabase. Habilitar Third-Party Auth diretamente daria erros de cast e poderia quebrar autorização.

## Decisão

O UUID interno em `koinon_private.identities.id` será a identidade canônica. Contas Supabase existentes preservam exatamente seus UUIDs. `identity_links` associa `(provider, issuer, subject)` único a um UUID, com estado e data de verificação; também impede dois subjects do mesmo provedor no mesmo UUID. Identidades desativadas não resolvem. O cadastro Firebase isolado não cria membership nem vínculo. E-mail nunca é chave de vinculação.

AUTH-01A migra apenas o registro privado, com backfill e trigger de novas contas Supabase. `current_identity_id()` é uma prévia fechada para Supabase Auth: exige emissor/audiência configurados, papel PostgreSQL `authenticated`, subject UUID, `auth.users` correspondente, link e identidade ativos. Não é chamada por políticas operacionais ainda. Não existe RPC de vinculação pública nem permissão de escrita nas tabelas privadas para `authenticated`.

```mermaid
flowchart LR
  S[Supabase Auth UUID] --> L[identity_links]
  F[Firebase UID verificado] -. AUTH-01B .-> L
  L --> I[identities UUID]
  I -. AUTH-01B .-> M[Memberships e RLS]
```

AUTH-01B deve migrar, de modo aditivo e testado, todas as FKs de usuário para `identities`, substituir cada uso de `auth.uid()` em políticas e funções por resolução canônica, criar vinculação auditada apenas após prova criptográfica dos dois provedores, e adaptar Next.js/Flask/Connect. Um servidor confiável pode usar credencial administrativa restrita somente para provisionamento/vinculação; ela jamais serve para consultas operacionais. A claim `role: authenticated` é apenas o papel PostgreSQL e não concede função Koinon.

AUTH-01C habilitará Third-Party Auth e provedores em ambiente descartável/homologação após testes reais de sessão, revogação, RLS, Storage/Realtime, custos e rollback. Até lá, todas as flags permanecem falsas.

## Alternativas

- Converter Firebase UID em UUID ou confiar em um UID que parece UUID: rejeitado por colisão/reivindicação de conta.
- Criar `auth.users` sintético para cada conta Firebase: rejeitado; sessões dos dois provedores não são intercambiáveis.
- Vincular por e-mail: rejeitado; e-mail não prova controle simultâneo das duas identidades.
- Consultas operacionais via `service_role`: rejeitado; contornaria RLS e isolation multi-tenant.
- Usar Firebase session cookie como token da Data API: rejeitado; o fluxo oficial passa um **ID token** por `accessToken`.

## Consequências

O esquema novo é privado e não altera permissões existentes. A migration é aditiva; ainda não comprova acesso Firebase ao workspace. A transição completa exige revisão de todas as FKs/RPCs, testes negativos com duas organizações e plano específico de desativação. Não executar esta migration em banco remoto nesta fase.

## Adendo AUTH-01B.1 · 2026-12-08

Três migrations posteriores corrigem colisões e exclusões de contas Supabase, migram 21 FKs para o UUID canônico e trocam as dependências operacionais diretas de `auth.uid()` pelo resolvedor privado. O issuer Supabase local é inserido somente pelo `supabase/seed.sql`; Firebase não é habilitado. A transição, testes, locks e bloqueios B.2/B.3 estão em [AUTH-01B](../../design/auth-01b-implementation.md). O texto AUTH-01A acima permanece como histórico da decisão inicial.

## Adendo AUTH-01B.2 · 2026-12-08

A "credencial administrativa restrita" prevista acima é o papel `koinon_identity_broker`: NOLOGIN, sem BYPASSRLS, com acesso apenas a 6 funções `SECURITY DEFINER` em um schema próprio, usado por um login criado pelo operador. Não é `service_role`. O provisionamento Firebase é idempotente e cria UUID sem membership. O vínculo exige prova recente das duas contas e um desafio de uso único, vinculado à sessão, com expiração. Um subject Firebase já provisionado sozinho não é mesclado. Detalhes, testes e limites em [AUTH-01B.2](../../design/auth-01b2-implementation.md).

## Adendo AUTH-01B.3 · 2026-12-08

Sessão SSR Firebase = ID token em cookie `HttpOnly`, renovado pelo navegador. Alternativas rejeitadas: session cookie Firebase (a Data API não aceita), refresh token no servidor (amplia o roubo possível), JWT próprio e `service_role`. O Admin SDK fica só no Flask. Consequência: o servidor não age por um usuário Firebase sem o navegador. Detalhes em [AUTH-01B.3](../../design/auth-01b3-implementation.md).
