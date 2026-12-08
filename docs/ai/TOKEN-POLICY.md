# Política de contexto

Vale para todos os agentes. Objetivo: gastar contexto em decisão e verificação, não em releitura.

## Leitura e busca

- Comece por `git status -sb`, HEAD, `docs/ai/PROJECT-STATE.md` e `docs/ai/HANDOFF.md`. Não refaça auditorias já registradas sem um motivo.
- Use `git grep -n`/`rg` com termo e caminho antes de abrir arquivos. Leia trechos (`sed -n`, offset/limit), não arquivos inteiros, quando bastar.
- Nunca carregue o repositório inteiro, `node_modules`, lockfiles, `docs/screenshots/`, evidências binárias ou `design-taste-frontend/assets`.
- Skills: o nome e a descrição bastam para escolher. Leia o `SKILL.md` só da skill ativada, e os arquivos auxiliares só se a tarefa exigir.

## Documentação externa

Prefira o guia local (`node_modules/next/dist/docs/`, ADRs, `docs/`). Na web, use a página oficial específica, não buscas amplas. Nunca envie código do projeto ou dados de membros em consultas externas.

## Ferramentas e modelos

- Prefira CLIs locais (`git`, `gh`, `supabase`, `psql`, `npx playwright`) a servidores MCP: o MCP adiciona definições de ferramentas ao contexto.
- Use subagentes ou execuções separadas para saídas verbosas (logs, suítes completas) e traga só o resumo. Para tarefas mecânicas, use modelos mais baratos quando a ferramenta permitir.

## Testes e logs

Rode o teste mais estreito que prove a mudança e, antes do commit, `git diff --check`. Reproduza no máximo as linhas de erro relevantes (cerca de 20) e cite o comando e o resultado. Nunca exponha segredos de logs.

## Compactação e handoff

- Ao compactar, preserve branch, HEAD, arquivos alterados, comandos e resultados, decisões e próxima ação.
- Troque de sessão (`/clear` ou nova sessão) entre tarefas não relacionadas.
- Ao concluir cada tarefa com alterações, atualize `docs/ai/HANDOFF.md` no mesmo commit (skill `agent-handoff`).

## MCP e plugins

O projeto não tem MCP configurado (`.mcp.json` ausente). Avaliação de 2026-12-08, com fontes oficiais:

| Ferramenta | Utilidade | Risco/custo | Recomendação |
|---|---|---|---|
| Supabase MCP | SQL e esquema; tem endpoint para a stack local do CLI (`localhost:54321/mcp`) | risco de prompt injection; o próprio Supabase desaconselha conectar a produção; no CLI o conjunto de ferramentas é limitado | **Opcional, só local**, `read_only` e nunca no projeto hospedado. `psql` + `supabase` CLI já cobrem AUTH-01B.2 |
| GitHub MCP | issues, PRs e Actions | token com escopo amplo; muitas ferramentas | **Não**: o `gh` CLI cobre o necessário. Se adotado: `--read-only` e `--toolsets` mínimos |
| Playwright MCP | navegador via árvore de acessibilidade | o próprio README sugere a CLI para agentes de código (menos tokens); não é barreira de segurança | **Não**: Playwright já está no projeto (`npm run test:e2e`) |
| Context7 | docs de bibliotecas por versão | envia consultas a um serviço externo; chave recomendada | **Não por padrão**: as docs Next locais são obrigatórias; usar só sob pedido, sem dados do projeto |
| Serena | navegação semântica via LSP | requer `uv`/Python 3.13; GPL-3.0; adiciona ferramentas | **Adiar**: avaliar se a navegação por `rg` ficar insuficiente |

Nada disso é necessário para AUTH-01B.2. Não instalar sem aprovação.
