# ADR 0002 — Redis como cache temporário

Status: **aceito** · 2026-12-04

Redis terá chaves com namespace por ambiente e organização, TTL obrigatório e falha degradável. Ele não é fonte definitiva de autorização, identidade ou estado durável. Em indisponibilidade, a API não publica detalhe de conexão e o cache devolve ausência/falha controlada.
