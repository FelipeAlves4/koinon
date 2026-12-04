# ADR 0003 — RabbitMQ e Celery para trabalho assíncrono

Status: **aceito** · 2026-12-04

RabbitMQ é o broker e Celery executa workers separados. As filas iniciais são `connect`, `notifications` e `diagnostics`; apenas `diagnostics` tem tarefa nesta fase, sem efeito externo. As tarefas possuem ID, correlação, limites, acks tardios e retentativa exponencial limitada.

Falha permanente é encaminhada a uma DLQ/fila de falhas configurada pela infraestrutura, alertada e investigada antes de reprocessamento manual. O consumidor futuro deverá aceitar chave idempotente persistida antes de qualquer efeito externo.
