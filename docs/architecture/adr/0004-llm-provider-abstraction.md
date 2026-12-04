# ADR 0004 — Abstração de provedores LLM

Status: **aceito** · 2026-12-04

A aplicação depende de um contrato de request/response que registra provedor, modelo, latência e tokens de entrada, saída e total. Gemini é o primeiro adaptador candidato; `MockLlmProvider` suporta testes. Nenhuma chamada real ocorre sem `GEMINI_API_KEY`, e não há métricas ou benchmarks inventados.
