# Agent Skills do Koinon

Registro da curadoria e procedência. As cópias locais são helpers sujeitos à hierarquia em `AGENTS.md`; nenhuma delas autoriza ação que a tarefa não tenha pedido.

## Skills próprias

| Skill | Responsabilidade | Referência oficial |
|---|---|---|
| `koinon-design-system` | UI, identidade, interação e acessibilidade | `DESIGN.md`, `UX-CONTRACT.md`, `docs/design/` |
| `koinon-architecture` | limites e decisões de arquitetura | `docs/ARCHITECTURE.md`, `docs/architecture/` |
| `koinon-security` | auth, autorização, tenant/data e ferramentas | `docs/SECURITY.md`, ADRs de segurança |
| `koinon-quality-assurance` | validação focada e evidências | `docs/design/design-review.md`, testes existentes |
| `koinon-react-bits` | seleção de padrões React Bits | `docs/design/react-bits-policy.md` |

## Skills externas instaladas

SHA fixado à revisão clonada em **2026-12-05**. Para atualizar, revisar novamente licença, instruções, assets e scripts e atualizar este registro.

| Skill(s) | Origem e revisão | Licença/estado | Dependências e observações |
|---|---|---|---|
| `emil-design-eng`, `animate`, `review-animations`, `animation-performance`, `mobile-native`, `break-ui`, `fix-layout-shift`, `learn-taste`, `remove-animations` | [emilkowalski/skills](https://github.com/emilkowalski/skills) — `f2a50de0df80919bea4a498af1c7d2b38bce5ebf` | MIT; `LICENSE-emilkowalski-MIT.txt` | Só os diretórios das nove skills e seus arquivos Markdown auxiliares foram copiados; sem scripts ou pacotes de runtime. `break-ui` e `learn-taste` ficam restritas a pedido explicitamente exploratório e não mudam produto/identidade sem aprovação. |
| `design-taste-frontend` | [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill) — `952435f63acece7d2fcb4b4d3c1786c1c43603e0` (v2.5.1) | MIT; `LICENSE-taste-skill-MIT.txt` | Diretório inteiro da skill (35,03 MiB / 1.631 arquivos) para manter recursos locais completos. Requer Node 22+ e Chrome/Edge/Chromium para verificadores; ffmpeg é opcional. Varredura estática dos 154 arquivos JS/MJS encontrou scripts que abrem Chrome, removem/gravem artefatos locais e consultam URLs de páginas/imagens (incluindo Wikimedia); nenhum script foi executado. Bloco `hooks` removido do frontmatter instalado para impedir hook automático; remoção registrada nesta tabela. Requer opt-in por tarefa para scripts/navegação externa, e nunca pode substituir DESIGN.md. |
| `transitions-polish` | [Jakubantalik/transitions.dev](https://github.com/Jakubantalik/transitions.dev) — `0216a76779c8832d94ccc70de281a8314280a74a` | Termos inclusos em `transitions-polish/LICENSE.txt`; permitem instalar/usar; não redistribuir como biblioteca concorrente | Contém `_root.css` e `_refine-rules.md` como referências. Só refina motion existente; não instalamos `transitions-dev` (sua biblioteca de novos efeitos sobrepõe `animate` e o motion system Koinon). Sem pacote de runtime. |
| `vercel-react-best-practices` | [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills) — `5a37a6329fbad3666c3207392a6a7c0110e92efb` | Skill declara MIT no frontmatter (`author: vercel`, `version: 1.0.0`); repositório não contém licença raiz | `SKILL.md` e diretório `rules/` (72 arquivos Markdown na origem, entre conteúdo e suporte); material Markdown, sem ferramentas runtime. Para uso, valide recomendações com documentação local Next 16.4.6 e ADRs do Koinon. Não copiamos `AGENTS.md` do repositório. |
| `playwright-cli` | `@playwright/cli` 0.1.25 (Microsoft), instalado pelo usuário em 2026-12-09; a skill vem embutida no pacote (`playwright-core`). Copiada de `.claude/skills/` para `.agents/skills/playwright-cli/` | Pacote declara Apache-2.0 nos metadados; arquivo de licença da skill não verificado | Removido `allowed-tools` do frontmatter (o adapter também não o propaga) e acrescentado, no topo, o resumo dos limites do Koinon. Nenhum pacote entrou em `package.json`. Origem do repositório e SHA não verificados por agentes |

## Candidatas não instaladas

- `web-design-guidelines` de Vercel: não foi copiada porque a skill no repositório `vercel-labs/agent-skills` não declara licença e o repositório não fornece licença raiz. `web-interface-guidelines` separado tem licença, mas isso não licencia retroativamente a skill. `koinon-quality-assurance` cobre o fluxo de revisão do projeto.
- `transitions-dev`: biblioteca ampla de receitas de novos efeitos; evitada para reduzir sobreposição. Usar `transitions-polish` só quando uma tarefa solicitar calibrar animação existente.
- Outras skills Emil fora das nove solicitadas: excluídas para manter seleção focada.

## Precedência e conflitos

`AGENTS.md` determina quando chamar cada helper e a precedência global: segurança/autorização, requisito funcional, acessibilidade, arquitetura, `DESIGN.md`/`UX-CONTRACT.md`, performance medida, helper externo e preferência estética. Next.js local instalado prevalece sobre orientação genérica da skill. `break-ui`, `learn-taste` e Taste são auxiliares exploratórios; não alteram UI automaticamente. `animate` cria movimento, `remove-animations` subtrai, `review-animations` audita e `transitions-polish` alinha motion já existente. Escolher apenas a skill que corresponde à tarefa.

## Integração e validação

Codex project-scope skill path: `.agents/skills/<skill-name>/SKILL.md`. Cada diretório instalado tem um `SKILL.md` com frontmatter `name`/`description`; skills próprias e externas são diretórios irmãos e não se sobrepõem por nome. A descoberta prática depende de iniciar uma nova sessão de Codex no projeto após instalação. Verificação desta alteração: estrutura/caminhos, nomes, descrições, auxiliares referenciados, revisões/licenças e ausência de hooks executáveis; scripts externos não foram executados. Consulte [OpenAI Codex skill installation](https://developers.openai.com/api/reference/cli) e [formato de skills](https://developers.openai.com/plugins/build/skills).

Nenhum pacote foi adicionado a `package.json` ou lockfile. Nenhuma skill acessou produção, credenciais ou dados reais; não foram criados hooks do Codex.

Claude Code descobre apenas `.claude/skills/`. Os adapters ali são ponteiros gerados por `node scripts/sync-claude-skills.mjs` (`--check` para validar); copiam só `name`, `description` e `disable-model-invocation`, sem hooks nem scripts. Não usar symlinks: o checkout Windows tem `core.symlinks=false`.
