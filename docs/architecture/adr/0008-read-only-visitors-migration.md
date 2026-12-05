# ADR 0008 — Primeira migração vertical: visitantes mensais

Status: **aceito** · 2026-12-04

A primeira operação é uma contagem read-only de pessoas `visitante` criadas no mês corrente, disponível apenas a gestores ativos e sob feature flag desligada por padrão. O cache tem namespace por organização e é consultado apenas após a autorização. Falhas de Supabase/Redis não expõem credenciais nem dados e nenhuma escrita é realizada.
