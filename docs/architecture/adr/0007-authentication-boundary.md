# ADR 0007 — Fronteira de autenticação e autorização

Status: **aceito** · 2026-12-04

O BFF obtém o JWT da sessão Supabase server-side e o Flask valida assinatura via JWKS, expiração, issuer e audience antes de qualquer acesso. A organização na URL é apenas uma candidata: o backend resolve vínculo ativo, papel permitido e status ativo da organização usando o mesmo JWT no Supabase REST, onde RLS continua em vigor. Não há service role nessa trilha.

Firebase continua desabilitado por `NEXT_PUBLIC_FIREBASE_AUTH_ENABLED=false` no Web e `FIREBASE_AUTH_ENABLED=false` no backend. O cliente Firebase usa singleton e não inicializa Auth/Analytics durante SSR; o backend já possui validador de Firebase ID Token com certificado rotativo, assinatura RS256, expiração, issuer e audience do projeto.

Não haverá associação automática por e-mail. A futura vinculação exigirá sessão Supabase válida, Firebase ID Token válido, confirmação explícita do usuário e registro auditável de uma relação única entre Firebase UID e usuário Supabase. A migration dessa relação, suas políticas RLS, recuperação de conta e rollback serão aprovados separadamente antes da ativação. Até então, memberships, RLS e isolamento por organização continuam exclusivamente no Supabase.
