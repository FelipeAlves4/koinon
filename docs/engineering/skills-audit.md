# Auditoria de Agent Skills

**Inventário local:** 16 diretórios em `.agents/skills` possuem `SKILL.md`. Foram lidos os arquivos de skill disponíveis e os catálogos locais associados; revisaram-se também `AGENTS.md`, `docs/agent-skills/README.md`, as regras de design/arquitetura/segurança, package metadata e arquivos de licença presentes. Skills não foram executadas e nenhuma foi instalada/atualizada. O arquivo de Skills oficial shadcn foi analisado pela página oficial pública.

## Inventário e cobertura

| Skill | Responsabilidade declarada | Relação com Koinon / avaliação |
|---|---|---|
| `koinon-architecture` | Arquitetura Koinon, fronteiras, ADR/C4 e disciplina de escopo | Fonte normativa mais específica de arquitetura; manter como autoridade do projeto. |
| `koinon-security` | Auth, papéis, tenant/RLS, privacidade, integrações, segredos e IA | Essencial e específica; complementa os guias de segurança sem substituir revisão de migrations/testes. |
| `koinon-design-system` | Identidade e UX aprovadas, acessibilidade, layout, conteúdo | Fonte normativa visual/UX; exigir precedência sobre inspo externa. |
| `koinon-quality-assurance` | Plano de testes, UX/responsivo/a11y e evidência | Excelente política de não alegar testes não executados e de preservar screenshots locais. |
| `koinon-react-bits` | Julgar padrão de catálogo React Bits | Política restritiva alinhada ao projeto; sobrepõe parcialmente design-system em motion, licenças e acessibilidade; deve ficar subordinada. |
| `vercel-react-best-practices` | 70 orientações React/Next de performance | Complementar e ampla; aconselhamento técnico, não contrato de arquitetura nem autoridade de produto. Checar regras específicas contra Next.js 16 instalado. |
| `animate` | Projetar nova animação com propósito, redução de movimento e custo | Sobrepõe motion-system, `emil-design-eng` e transitions-polish; aplicável apenas a trabalho de motion solicitado. |
| `animation-performance` | Diagnosticar jank/custo de frame | Complementar a `animate`/review-animations; seus números e afirmações de compositor são heurísticas e precisam profiling por browser. |
| `review-animations` | Auditar motion com gate e checklist | Sobreposição alta com `emil-design-eng`, `animate` e motion-system Koinon; `docs/design/motion-system.md` governa produto. |
| `remove-animations` | Subtrair motion desnecessário | Especializada e estreita; complementar a QA e acessibilidade. |
| `transitions-polish` | Ajustar motion segundo tokens externos transitions.dev | Duplicação com guias de motion e skills de Emil; usar apenas como referência opcional, nunca importar tokens sem aprovação. |
| `emil-design-eng` | Detalhes de componentes e interação/motion | Sobreposição ampla com Animate e review-animations. Bom repertório artesanal, mas regras específicas não devem substituir tokens e testes locais. |
| `design-taste-frontend` | Construção visual/landing com biblioteca extensa | Foco em marketing; ampla e possivelmente prescritiva em estética. `koinon-design-system` e `DESIGN.md` prevalecem; scripts não são necessários para auditoria. |
| `mobile-native` | Refinar sensação mobile/PWA e touch | Complementar à orientação mobile Koinon, mas pode solicitar inspeção em dispositivo real; claims requerem hardware, não fonte. |
| `fix-layout-shift` | Diagnosticar CLS em todas páginas e produzir evidência | Sobreposição com design review e Vercel perf; só executar quando CLS for objetivo, em baseline preservada e browser disponível. |
| `break-ui` | Stress test com conteúdo extremo | Complementa QA; o requisito de “Demo data / Worst case” adiciona mecanismo funcional que não deve ser incorporado por padrão. Fixture local e comando existente preferíveis. |
| `learn-taste` | Converter feedback de sessão em regras permanentes | Sobrepõe `DESIGN.md`, skills locais e documentação; só usar após aprovação explícita de regra. |

## Responsabilidades que já estão cobertas

- Arquitetura/limites e ADR: `koinon-architecture`, `docs/ARCHITECTURE.md`, `docs/architecture/*`.
- Segurança e privacidade: `koinon-security`, `docs/SECURITY.md`, migrations/RLS, auth policy e testes existentes.
- Visual, conteúdo, acessibilidade, responsivo e motion: `koinon-design-system` + `DESIGN.md`, `UX-CONTRACT.md`, `docs/design/*`.
- Qualidade e como relatar limites: `koinon-quality-assurance`, Vitest, Pytest, Playwright, CI.
- Performance React: Vercel skill, Next.js local docs e testes/builds da CI.
- Landing/estudo de interface e motion especializado: Skills externas especializadas, condicionadas a design rules e consentimento de escopo.

## Conflitos, duplicações e riscos

1. **Motion:** 5+ Skills externas prescrevem curvas, duração ou motion divergentes entre si e dos tokens em `docs/design/motion-system.md`. Resolver por hierarquia: UX/DS Koinon → padrão do componente existente → melhor evidência de plataforma; skill externa só informa opções.
2. **Regras Next:** Vercel best practices pode refletir APIs/versões antigas. `AGENTS.md` exige docs embarcadas da versão instalada; em Next 16.4.6 verificar `node_modules/next/dist/docs` antes de editar código.
3. **Marketing vs workspace:** design-taste e React Bits podem sugerir efeitos/estrutura inadequados ao dashboard. Aplicar somente nas superfícies e casos que seus escopos autorizam.
4. **Automação de skill:** `design-taste-frontend`, `fix-layout-shift`, etc. incluem scripts, mídia e instalações sugeridas. Conteúdo local não implica confiança no código ou licença de cada asset. Não executar script antes de revisar origem, licença, dependências, rede e arquivos que modifica.
5. **Escopo/Naming:** documentação geral de Skills menciona atores/helpers que não estão neste inventário local (ex.: improve-animations, find-animation-opportunities); não alegar que essas skills existem. Só 16 `SKILL.md` foram inventariados.
6. **`learn-taste`:** recomenda persistir preferências; pode criar regra permanente a partir de feedback particular. Exigir decisão explícita e explicar impacto antes de alterar norma compartilhada.
7. **Acessibilidade automatizada:** nenhum catálogo substitui teste manual por teclado/leitor de tela e, quando disponível, participação de usuários com deficiência.

## Avaliação da Skill oficial shadcn/ui

Página oficial: [ui.shadcn.com/docs/skills](https://ui.shadcn.com/docs/skills). A Skill dá contexto por `components.json`, CLI e temas, e instruções para localizar/adicionar/compor componentes e registries. O repo já possui `components.json` com Next/React, Tailwind v4, aliases, CSS variables e Lucide; `package.json` usa Radix primitives (`@radix-ui/react-dialog`) e componentes locais em `src/components/ui` (`button.tsx`, `dialog.tsx`). Portanto, parte do contexto já existe.

**Recomendação:** não instalar agora. A documentação oficial recomenda `pnpm dlx skills add shadcn/ui`; isso executaria um instalador externo que adiciona instruções/scripts no repo. Para adoção futura: revisar skill resolvida e commit/origem, LICENSE, script invocado em cada turno, efeitos do CLI, respeito ao `components.json`, Tailwind v4/Next 16 e aliases; conferir diff sem adicionar dependências, rodar lint/typecheck/test e revisar acessibilidade. Foco em reduzir erros de composição local, não trocar os componentes existentes ou delegar identidade a preset. Essa revisão não instalou nada.

## Recomendações de governança

- Manter `AGENTS.md` como índice e esclarecer precedência explícita entre skills locais, skills externas, docs oficiais e version pin.
- Criar matriz curta “autoridade → especialização → evidência/teste” em docs/agent-skills.
- Marcar skills com `third-party`, `origin`, `license`, `version`, `scripts/network`, arquivos criados, última revisão, manutenção e aprovação.
- Revisar hashes e diff em upgrade; excluir assets não usados para reduzir ruído e superfície de supply chain, sem apagar conteúdo até análise de necessidade/licença.
- Unificar política de movimento: os tokens do Koinon são fonte de produto; regras Emil/transition são sugestões de implementação sujeitas a medida e preferência reduzida.
- Preferir regras Next embarcadas e `package.json` lockfile sobre texto de Skills datado.

## Proveniência/limites da auditoria

Skills do projeto são conteúdo no próprio repo, mas algumas pastas incluem bibliotecas, mídia e scripts de origem externa (arquivos/licenças MIT de design-taste e Emil estão presentes). A leitura não estabelece autoria para todos os assets nem revisão de todo código acessório; nenhuma execução aconteceu. Página shadcn e informação de produto consultadas em 7/12/2026. Nenhum terceiro recebeu código ou dados do Koinon.
