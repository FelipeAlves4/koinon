# ADR 0005 — Migração progressiva sem bypass de RLS

Status: **aceito** · 2026-12-04

Não haverá migração de banco, role de serviço ou troca de autenticação nesta fase. Cada regra que sair do Next.js precisará manter equivalência de identidade, organização, permissões, sessão e auditoria. O BFF atual só chama status, sem repassar credenciais ao navegador.
