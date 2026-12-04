# ADR 0001 — Flask para o backend incremental

Status: **aceito** · 2026-12-04

## Contexto

O frontend Next.js acumula interface, BFF e integrações. É necessário introduzir Python sem interromper o produto atual.

## Decisão

Criar uma API Flask independente com application factory, blueprints versionados, tratamento central de erro, configuração por ambiente, logs estruturados e execução por Gunicorn. A primeira fatia é somente health/status.

## Consequências

O Next.js continua responsável por autenticação, RLS e fluxos existentes. Regras novas só migram depois de uma fatia vertical autorizada e testada.
