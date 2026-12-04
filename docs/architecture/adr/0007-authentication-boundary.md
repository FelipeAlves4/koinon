# ADR 0007 — Fronteira de autenticação e autorização

Status: **aceito** · 2026-12-04

O BFF obtém o JWT da sessão Supabase server-side e o Flask valida assinatura via JWKS, expiração, issuer e audience antes de qualquer acesso. A organização na URL é apenas uma candidata: o backend resolve vínculo ativo, papel permitido e status ativo da organização usando o mesmo JWT no Supabase REST, onde RLS continua em vigor. Não há service role nessa trilha.

Firebase continua desabilitado. Uma eventual adoção deverá criar uma associação auditável entre Firebase UID, usuário Supabase, membership, sessão e recuperação de conta antes de qualquer cutover.
