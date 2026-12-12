# Product Experience 01 · Auditoria de UX/UI

Branch `launch/product-experience-01`, de `launch/whatsapp-communication-center-02` @ `79fe28b`. Fase de **diagnóstico**: nenhuma tela foi redesenhada, nenhuma funcionalidade mudou. Backlog em [product-experience-backlog.md](product-experience-backlog.md), ordem em [product-experience-roadmap.md](product-experience-roadmap.md). Evidências em `docs/evidence/product-experience-01/`.

## 1. Método e o que realmente foi feito

| Item | Como | Limite honesto |
|---|---|---|
| Execução | `next dev` local, Chromium do Playwright, **dados sintéticos**; sem backend, sem Supabase, sem rede externa | Servidor de desenvolvimento: **não** serve para medir desempenho |
| Capturas | 21 rotas × 7 larguras (320, 360, 390, 430, 768, 1024, 1440) = **147 páginas**, todas HTTP 200, 0 erros de console | Em disco 165 arquivos (~11 MB); no repositório foram guardados 48 (390/1440 das telas críticas, 320 do admin, a jornada da Central e do cadastro) |
| Inspeção visual | Eu **olhei** 9 imagens (Central vazia 390, Conexões 390 e 1440, pareamento 320, visão geral 390, pessoas 390, admin 320, Comunicação/WhatsApp 390, cadastro de visitante em erro 390). As demais foram avaliadas **só por métricas automáticas** | Não é revisão visual das 147 |
| Métricas | Sonda JS por página: overflow horizontal, alvos de toque, nomes acessíveis, tamanhos de fonte, contraste calculado (`metrics-lab.json`) | Sonda minha, não ferramenta certificada |
| Acessibilidade automática | axe-core (instalado **fora** do repositório, sem nova dependência), tags WCAG 2.0/2.1/2.2 A/AA + best-practice, 15 rotas × 2 larguras (`axe.json`) | Automação cobre uma parte pequena do WCAG; **não** há alegação de conformidade |
| Desempenho | Não medido (ver §8) | Nenhum número de LCP/INP/CLS é afirmado |

### Cobertura não alcançada
- **(Atualizado pelo AUD-01, ver §12.)** Localmente, as páginas autenticadas reais (`/area/*`, `/platform/*`) não puderam ser executadas (exigem Flask + Supabase + sessão). Foram inspecionadas pelos fixtures de desenvolvimento já existentes (`/visual-test/area|cuidado|dashboard|jornadas|links|whatsapp`) e por um fixture novo da Central (`/visual-test/central`, API falsa em memória). Isso valida CSS e composição, **não** dados reais, permissões nem carregamento autenticado. Essa lacuna foi fechada para `/area/*` pelo AUD-01 (captura autenticada no CI); `/platform/*` continua sem captura.
- Perfil individual `/area/pessoas/[id]`, editor de jornadas, conta, plataforma e formulário público `/f/[slug]` **não foram capturados**.
- Central: só Visão geral vazia, Conexões, criação e diálogo de pareamento foram capturados. **Mensagens e Atividade com dados não foram capturadas**; envio, simulação e polling ponta a ponta continuam provados apenas pelo E2E do CI (`48451116263`).

## 2. Contratos de design: documentado × realmente adotado

| Tema | Documentado | Realidade observada |
|---|---|---|
| Paleta (Deep/Emerald/Mint/Ivory/Gold) | `DESIGN.md` | Presente como 5 variáveis em `:root`. `globals.css` tem **163 hex distintos** (250 usos); `workspace.css` 38 distintos com 26 variáveis. Paleta de marca é ponto de partida, não sistema |
| Tokens semânticos | "proposta"; adicionar aliases | **Não adotados**: variáveis são primitivas (`--deep`, `--muted`…). Care usa roxo `#71458d` fora da marca |
| Tipografia | Georgia/Arial até experimento | Confirmado: Georgia (títulos) + Arial, sem `next/font`. Sem webfont ⇒ sem salto por fonte, mas a aparência depende do SO |
| Escala de espaço de 4 px | Sim | Valores arbitrários (9, 13, 17, 19, 21, 27 px etc.) por todo o CSS |
| Foco visível | Sim | **Adotado**: `:focus-visible` global, 3 px dourado. Visto no campo com erro (jornada do visitante) |
| Reduced motion | Sim | Presente (`prefers-reduced-motion`: 2 regras em `globals.css`, 1 na Central) |
| Select/Date nativos | UX-CONTRACT | Adotado. Mover cartão do Care por select: adotado |
| Alvos de toque 44–48 px | `mobile-experience.md` | **Parcial**: `.button-md` 43 px, `.button-sm` **34 px**, inputs 39 px, menu inferior 48 px |
| Áreas seguras | Sim | Parcial: `env(safe-area-inset-bottom)` só nos menus inferiores |
| CSS legível/por domínio | Meta do plano | `globals.css` (60 KB) **minificado em linhas únicas**; componentes `demo-app.tsx` com linhas de até 2,9 mil caracteres |
| Estados vazio/carregando/erro | Sim | `area/loading.tsx` e `area/error.tsx` existem; `platform/intelligence` também. Demais rotas dependem do que o componente faz |

## 3. Inventário de telas

Classificação: **Funcional** (dado real, autenticado), **Demonstrativa** (`/demo/*`, LocalStorage), **Fixture** (só dev), **Indisponível por flag**, **Não verificada**.

| Módulo | Rota | Estado | Capturada |
|---|---|---|---|
| Site | `/` | Funcional (marketing) | Sim, 7 larguras |
| Login | `/login` | Funcional | Sim |
| Cadastro público | `/f/[slug]` | Funcional | **Não** |
| Dashboard | `/area` | Funcional | Via fixture `/visual-test/area` e `/dashboard` |
| Pessoas / Visitantes | `/area/pessoas` · `/area/[module]` | Funcional | Demo (`/demo/gestor/pessoas|visitantes`) e fixture |
| Perfil individual | `/area/pessoas/[id]` | Funcional | **Não** |
| Links de cadastro | em Pessoas | Funcional | Fixture `/visual-test/links` |
| Cuidado pastoral | `/area/[module]` (cuidado) | Funcional | Demo e fixture |
| Jornadas | `/area/jornadas`, `/editor` | Funcional | Fixture `/visual-test/jornadas`; editor **não** |
| Tarefas | em Cuidado | Funcional | Demo |
| Comunicação | `/area/comunicacao` | Funcional (Meta) / mock | Fixture `/visual-test/whatsapp` e demo |
| Central de Comunicação | `/area/comunicacao/central` | Indisponível sem `KOINON_WHATSAPP_CENTER_UI_ENABLED` | Fixture `/visual-test/central` |
| Connect IA | `/area/conectividade` | Funcional (mock/flags) | **Não** |
| Relatórios, Agenda, Configurações, Ministérios, Grupos | demo e `/area/[module]` | Demonstrativos no `/demo`; no `/area` dependem do módulo | Demo apenas |
| Conta | `/area/conta` | Funcional | **Não** |
| Plataforma | `/platform/*` (6 rotas) | Funcional (operador) | **Não** |
| Demo | `/demo/{gestor,lider,comunidade,admin}` | Demonstrativa | Sim |
| Visuais de teste | `/visual-test/*` | Só dev (404 em produção) | Sim |

## 4. Diagnóstico visual

Confirmado por imagem:
- **Hierarquia boa nas telas operacionais.** Visão geral e Pessoas em 390 px têm título serifado, CTA principal único, indicadores em grade 2×2 e tabelas que viram colunas curtas legíveis. O tom é acolhedor e não parece painel genérico.
- **Central de Comunicação (hipóteses do ChatGPT, validadas):** coluna única de ~920 px alinhada ao topo, com grande área vazia a 1440 px (`cc-3-criada-1440.jpg`): confirmado, mas é o estado inicial (um canal, sem dados); o efeito com mensagens **não foi visto**. Caixas com borda: confirmado e coerente com o resto do produto. Fontes de 12–13 px: confirmado em `central.css` (7 declarações de 12–13 px, 1 com `!important`). Poucas regras mobile: confirmado (1 `@media (max-width: 640px)`), e na prática a tela funciona em 390 px, exceto as abas (PX-005).
- **Demonstração no mobile gasta ~160 px** só com dois selects empilhados e um aviso antes do conteúdo (`demo-gestor-visao-390.jpg`).
- **Pareamento:** o QR simulado é inequívoco ("QR SIMULADO — demonstração") e o aviso de modo de demonstração fica no topo da Central: bom para confiança.

Provável artefato (não é defeito): o menu inferior fixo aparece no meio das capturas de página inteira; é efeito de `fullPage`. Não foi confirmado cobrimento real de conteúdo.

## 5. Diagnóstico mobile

- **Navegação:** o demo mostra só 5 de 17 seções no menu inferior (`nav.slice(0,5)`) e a barra lateral some em 390 px; seções como Tarefas, Relatórios e Configurações ficam sem caminho no celular. Para o `/area` real existe menu inferior próprio (`area-mobile-nav`, itens de 48 px, safe-area), **não inspecionado autenticado**.
- **Alvos de toque a 390 px** (elementos interativos < 44 px): Cuidado demo 56/61, Comunicação demo 46/53 (30 caixas de seleção de 13×21 px), Agenda 38/43, Pessoas 18/23. Botões `sm` de 34 px nos diálogos da Central.
- **Campos:** 14 px (selects do topo do demo a 11 px). Em iOS, campos < 16 px dão zoom automático ao focar: **hipótese forte, não testada em aparelho**. E-mail e telefone do cadastro sem `inputmode`/`autocomplete`.
- **Diálogos:** o de cadastro de visitante ocupa 630 de 700 px e rola; o de pareamento da Central a 320×568 também rola e o QR fica cortado até rolar.
- **Cadastro de visitante em culto** (demo): Visão geral → "Novo visitante" leva à lista (não abre o formulário) → "Novo visitante" de novo → 1 campo obrigatório (nome) entre 7 → salvar. **4 interações** no melhor caso. A validação é boa: foco vai ao campo, mensagem em texto, anel de foco visível.
- Teclado virtual, uma mão e áreas seguras: **não testados em aparelho real**.

## 6. Diagnóstico de acessibilidade (meta WCAG 2.2 AA)

| Verificação | Resultado | Valor da evidência |
|---|---|---|
| axe-core (30 execuções) | 2 achados: `heading-order` (h3 sem h2 nas colunas do Kanban de Cuidado) e `scrollable-region-focusable` (`.table-wrap` na Comunicação, rolagem sem foco por teclado) | Automatizado; cobre pouco |
| Contraste | 0 achados na sonda e no axe | Sem teste em estados hover/disabled/foco |
| Landmarks | 1 `h1` e 1 `main` em todas as 21 rotas; `lang="pt-BR"` | Sólido |
| Nomes acessíveis | Nenhum controle sem nome nas telas reais (os "sem nome" a 1024 px eram itens recolhidos, falso positivo da sonda) | Sólido para o DOM visível |
| Alvo mínimo 24×24 (WCAG 2.5.8) | Candidatos: 30 caixas de seleção 13×21 px em Comunicação; verificar se o rótulo amplia a área | A verificar |
| Foco | Global e visível; diálogo da Central prende o foco e fecha com Esc; **o foco não volta ao botão que abriu o diálogo** (voltou ao título da página) | Medido no fixture |
| Alternativa a arrastar | Select nativo para mover cartões | Documentado e observado |
| Movimento reduzido | Regras existem | Não exercitado |
| Zoom 200% / reflow 320 px | Reflow a 320 px sem overflow, exceto `/demo/admin` | 200% não testado |
| Leitor de tela | Não testado | — |

## 7. Central de Comunicação (Fase 02) e pendências

- Diálogo de pareamento: rótulo presente, foco dentro, Esc fecha, em 320/390/1440. **Polling:** código inspecionado (`connections.tsx`): 3 s, teto de 5 min, `alive` + `clearTimeout` na limpeza. Cancelamento ao fechar e expiração são exercitados só pelo E2E do CI; **não há teste de componente** (sem jsdom).
- Módulo desabilitado e estados de erro/recuperação: cobertos por pytest/Vitest, **não vistos em tela**.
- Abas: a quarta ("Atividade") fica cortada a 390 px e some a 320 px sem indicação de rolagem (`cc-3-criada-390.jpg`). Candidato a P1.
- Estado desabilitado do "Criar conexão" é claro e traz a explicação.

## 8. Desempenho e fluidez

- **Medido:** nada em laboratório confiável. Capturas rodaram em `next dev`.
- **Observado no código:** sem `next/font` (sem custo de fonte); polling da Central limitado e limpo; `loading.tsx` só em `/area` e `platform/intelligence` (outras rotas sem skeleton de rota); botões usam `transition` de transform/cor (sem animação de layout vista).
- **Pendente:** LCP/INP/CLS, tamanho de bundle e requisições redundantes exigem `next build` + `next start` e Lighthouse/Playwright tracing em modo produção, dados de laboratório, **separados** de métricas de campo (nenhuma existe). Item PERF-01.

## 9. Design System: evolução proposta (não implementada)

1. **Aliases semânticos sobre a marca**, sem mudar aparência: `--color-text`, `--color-text-muted`, `--color-surface`, `--color-border`, `--color-action`, `--color-danger`, `--color-focus`, e uma família por domínio (Care) mapeada para a paleta ou aprovada à parte. Emerald `#258C78` com texto branco dá 4,12:1 (documentado em `DESIGN.md`): usar `#176B59` (6,40:1) para texto de botão pequeno.
2. **Escala tipográfica**: mínimo 14 px para texto de leitura, 12 px só para metadados não essenciais, 16 px em campos (evita zoom no iOS).
3. **Escala de alvos**: `Button` md = 44 px; sm = 40 px (e 44 em coarse pointer); campos 44 px.
4. **Padrões compartilhados**: cabeçalho de página, abas rolantes com indicação, tabela→lista no mobile, diálogo como bottom sheet no celular, estados vazio/erro/carregando.
5. **Reduzir o CSS**: migrar blocos minificados de `globals.css` por domínio, em passos pequenos e com screenshots antes/depois.
6. Referências (Linear, Attio, Notion, Stripe) só como princípios: hierarquia, densidade, simplicidade, clareza. Sem copiar layouts.

## 10. Jornadas críticas

Só foi possível medir o que existe no demo e nos fixtures. As demais ficam registradas como **não avaliadas** (exigem sessão real).

| # | Jornada | Avaliação | Evidência |
|---|---|---|---|
| 1 | Login | Tela simples, 5 alvos, `h1`/`main` corretos; fluxo autenticado não executado | `login-*.jpg` |
| 2 | Entender o dashboard | Boa hierarquia no demo (390/1440) | `demo-gestor-visao-*.jpg` |
| 3 | Cadastrar visitante | 4 interações; CTA do painel não abre o formulário (PX-011) | `j-visitante-*.jpg` |
| 4 | Encontrar pessoa | Busca + 2 filtros; 185 pessoas paginadas de 10 em 10 | `demo-gestor-pessoas-390.jpg` |
| 5–8 | Editar, acompanhar, tarefa, jornada | **Não avaliadas** (perfil e editor não capturados) | — |
| 9 | Connect | **Não avaliada** | — |
| 10–11 | Conectar e enviar (simulado) | Conectar: criar → parear → concluir validado visualmente; **envio não visto em tela** | `cc-*.jpg`, E2E do CI |
| 12 | Relatórios | Demo apenas | `demo-gestor-relatorios-*.jpg` |

## 11. Critérios verificáveis de qualidade (propostos)

- Nenhum overflow horizontal em 320–1440 px em rotas de produto (sonda `hOverflow=false`).
- ≥ 95% dos alvos interativos ≥ 44 px (≥ 24 px sempre) em 390 px; botões primários 44 px.
- Campos ≥ 16 px em viewport coarse.
- axe-core sem violações `serious/critical` nas rotas críticas; `moderate` com justificativa.
- Diálogos devolvem o foco ao disparador; cabem em 320×568 com ações visíveis (ou com rolagem declarada).
- Texto de leitura ≥ 14 px; nada < 12 px.
- Em modo produção: LCP ≤ 2,5 s e CLS ≤ 0,1 em laboratório (INP só com interação real), reportados com o ambiente.
- Capturas antes/depois guardadas por mudança visual.

## 12. AUD-01 · Captura autenticada das telas reais (CI)

Novo teste de **observação** `tests/product-experience-audit.spec.ts`, ligado ao passo Playwright do job `auth-stack-smoke` (não bloqueia o build; só roda com `KOINON_PX_AUDIT=true`). Entra como gestor sintético da organização Alfa, cria pela API uma conexão simulada e uma mensagem (para a Central ter dados), e captura 11 rotas reais em 7 larguras. Artefato `px-audit-authenticated` (run `48457760706`, retenção de 14 dias); cópia curada em `docs/evidence/product-experience-01/authenticated/` (27 arquivos, incluindo `px-metrics.json`).

**Resultado medido:** 77 páginas, todas HTTP 200, 0 erros de console, **0 overflow horizontal** de 320 a 1440 px. As 4 abas da Central foram capturadas com dados. `delivered` simulado devolveu 422 no preparo (a mensagem ficou "Aceita"); o estado entregue não foi capturado. `/area/conta` responde 404 por desenho (exige Firebase Auth, desligado), não é defeito. O servidor do CI é `next dev`: **continua sem medição de desempenho**.

**Visto por mim (8 imagens reais):** Visão geral 390, Perfil 390, Cuidado 390, Central Mensagens 390, Central Atividade 320, Central Visão geral 1440.

**O que a tela real mostra (corrige o diagnóstico baseado no demo):**
- O shell real é bem melhor que o demo: cabeçalho com menu, trilha, título e organização; barra lateral clara a 1440 px; menu inferior de 3 itens no celular.
- **Central com dados a 1440 px está boa** (status, botão principal, indicadores, atividade, primeiros passos): a preocupação PX-014 (coluna vazia) valia só para o estado inicial.
- **Abas cortadas é um padrão repetido**: Central (a 320 px a aba ativa entra, as outras ficam parcialmente fora), Perfil ("Visão geral / Dados cadastrais / Visitas / A…") e Cuidado ("Histórico" cortado).
- **Cuidado no celular:** quatro cartões de indicadores empilhados empurram as abas para ~800 px e o quadro tem colunas com rolagem lateral, cartões cortados ("Contato pe…").
- **Perfil no celular:** página única de ~2,9 mil px com todas as seções empilhadas; o telefone aparece completo na tela de gestor.
- **Alvos < 44 px (390 px):** Visão geral 23 de 31, Pessoas 18 de 21, Perfil 24 de 27, Cuidado 10 de 18, Central 5 de 12.
- **Textos < 12 px** (320 px): Cuidado 22 elementos, Pessoas 15, Comunicação 12.
- Central/Mensagens: no instante da captura o seletor de destinatário mostrava "Carregando…" (captura a 600 ms; não confirma lentidão).
