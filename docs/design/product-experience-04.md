# Product Experience 04 · Experiência operacional e refinamento de fluxos

Branch `launch/product-experience-04` (base `launch/product-experience-03` @ `02d760f`). Só camada de interface: sem mudança em backend, autenticação, autorização, RLS, consentimento, ChannelService, provedores ou flags. Sem PR, merge ou deploy. CI final: run `48554277569`, quatro jobs verdes (quality, isolated-sql, auth-stack-smoke, infrastructure). Evidências: `docs/evidence/product-experience-04/` e artefato de CI `px-audit-authenticated`.

## Fluxos melhorados

| Fluxo | Antes (PX 03) | Depois (PX 04) |
|---|---|---|
| Cadastro de visitante (PX-008) | "Novo visitante" levava à lista; 4 interações; 7 campos | Botão no topo da Visão geral abre o cadastro direto (`/area/pessoas?novo=visitante`). 1 toque para abrir, preencher e 1 toque para salvar = 2 ações de navegação. Mesmo formulário e mesma action `savePerson` |
| Perfil mobile (PX-023) | 2677 px a 390 | **844 px** (uma seção por vez; −68%) |
| Jornadas personalizadas (Cuidado) | Quadro empilhado, formulário antes da lista | Botões de etapa (2 colunas, 44 px), uma etapa por vez, filtros em grade; quadro de colunas no desktop |
| Seleção de destinatários (PX-012/014) | Select sem retorno | Contagem de elegíveis anunciada, confirmação "Para: nome" com consentimento, telefone nunca exibido |
| Central autenticada | Pareamento sem captura | 9 capturas de estados reais (ver abaixo) |

### Cadastro rápido (detalhe)

- Campos iniciais: Nome (obrigatório, autofoco), Telefone (opcional, `type=tel`, `inputmode=tel`, `autocomplete=tel`, padrão E.164 mantido), Congregação (obrigatória). Situação (padrão visitante) e e-mail (`inputmode=email`) ficam em "Mais dados (opcional)": 3 campos à vista, antes eram 7.
- Nenhum campo obrigatório foi ocultado ou alterado; a validação é a mesma. O formulário completo ("Nova pessoa") segue com todos os campos à vista (teste).
- Salvar: botão com estado de carregamento, trava contra envio duplo (clique duplo cria uma pessoa só: teste), confirmação "Visitante cadastrado", "Cadastrar outro visitante" (formulário limpo, foco no nome), "Ver perfil".
- **Cadastrar não autoriza mensagens.** O texto diz isso e o teste confirma "Não autorizado" nos três consentimentos do perfil criado.

## Decisões de UX

- **Perfil por seção no celular, só com CSS** (`:target` + `:has()`, em `people.css`): a barra de seções são âncoras reais; `#secao` na URL abre a seção certa, sem âncora abre "Visão geral", histórico e botão Voltar funcionam, nada depende de JavaScript. As outras seções continuam no HTML. No desktop, todas visíveis. Sem `role=tab` (são âncoras de navegação, não painéis), então não há semântica falsa de abas.
- **Jornadas personalizadas** reusam os mesmos dados e a mesma ação de mover; só a apresentação muda no celular (padrão já usado no legado em PX 03). Alternativa ao arrastar: o seletor de etapa do cartão.
- **Texto operacional 14 px** em listas, detalhes e notas dos componentes tocados (regra `:root:root` em `design-system.css`). Metadados (selos) seguem 12 px.
- **PX-025 (privacidade visual no Perfil): decisão de produto = adiar.** Mascarar telefone/e-mail exige preferência persistida (backend, fora do escopo) e um mascaramento só no navegador daria pouca proteção e falsa sensação de segurança (não é controle de segurança; o dado já está no HTML). Gestor autorizado vê o dado; RLS e papéis seguem sendo o controle. Proposta para fase futura: "ocultar dados sensíveis" por sessão, com preferência no servidor, após decisão do produto.

## Componentes reutilizados

`Dialog`, `Button` (loading), `StateMessage`, `SectionNav`, `Field` e classes existentes (`journey-*`, `care-*`, `cc-*`). Nenhum componente novo duplicado.

## Métricas (mesmo teste, dados e método; CI `48540541247` PX 03 → `48554277569` PX 04)

| Métrica (390 px, área autenticada) | PX 03 | PX 04 |
|---|---|---|
| Alvos ≥ 44 px (`/area`, exceto `platform-acessos`) | 153/153 (100%) | 144/144 (100%); a 320: 143/143 (100%) |
| Campos < 16 px | 0/12 | 0/12 |
| Texto operacional < 14 px | 206/385 | 164/353 |
| Overflow horizontal | 0 rotas | 0 rotas |
| Altura do Perfil | 2677 px | 844 px |
| Visão geral · botão principal | em "Acesso rápido", y 700 | "Novo visitante" no topo, y ≈ 222 (teste exige < 500 a 320 e 390; passou) |
| Pessoas (altura) | 2233 | 2245 (sem mudança relevante) |
| Cuidado legado, primeiro cartão | y 484 | y 484 (igual) |
| Ações para cadastrar visitante | 4 + 7 campos | 2 (abrir + salvar), 3 campos |

Observações honestas: a métrica `quickAction` do auditor mede os links de "Acesso rápido" (707 px, quase igual ao antes); o ganho vem do botão principal movido para o topo, medido por teste e captura (`authenticated/px-dashboard-390.jpg`). Os cartões de indicadores não foram reordenados. A 1440 px o total de alvos ≥ 44 px é 30,5% (controles de desktop, fora da meta mobile). Texto < 14 px caiu 20%, mas **não zerou** (164): a meta "≥ 14 px" fica parcial.

## Central (capturas autenticadas, 360 × 640, provedor Mock)

`authenticated/px-state-*.jpg` e `px-states.json`: 1 sem conexão (Conexões), 2 aguardando pareamento, 3 diálogo de pareamento com QR simulado, 4 pareamento concluído, 5 conectado, 6 com mensagem sintética em Visão geral, Mensagens e Atividade. Provado em CI: botão principal do pareamento visível (borda inferior 552 de 640, altura 44), Escape fecha e devolve o foco ao botão "Parear", conclusão simulada leva a "Conectado", 100% dos alvos ≥ 44 px e sem overflow. Tudo marcado como simulado; nada real foi enviado.

## Acessibilidade

axe-core (wcag2a/aa, 2.1/2.2 AA, best-practice) em 16 rotas (landing, login, 8 demos, fixtures de área, central, cuidado, jornadas, links, whatsapp) a 390 e 1440 px: **0 achados**. Os dois problemas anteriores (demo `heading-order` no Kanban; `scrollable-region-focusable` na tabela de Comunicação do demo) não aparecem mais. As rotas autenticadas reais não foram varridas pelo axe (a sonda de layout sim). Não se afirma conformidade WCAG completa.

## Testes executados

- Local: `tsc --noEmit`, `eslint src tests`, Vitest da Central, Playwright `mobile-navigation` + `design-system` (33 testes, passaram; um falhou uma vez de forma intermitente e passou na repetição).
- CI `48554277569`: quality, isolated-sql, auth-stack-smoke (inclui `tests/px04-auth-flows.spec.ts`, `mobile-navigation`, `design-system`, jornada de 18 passos da Central, auditoria autenticada) e infrastructure, todos verdes.
- Novos: cadastro direto de visitante a 320 e 390 (autofoco, atributos de teclado, validação de nome/telefone, clique duplo, persistência, consentimento não concedido), formulário completo preservado, Perfil por seção a 390 (links profundos, as 9 seções), desktop com todas as seções, jornadas personalizadas e seleção de destinatários a 320/390.

## Problemas resolvidos / regressões / pendências

- Resolvidos: PX-008, PX-012 (feedback), PX-014 (feedback de elegibilidade), PX-023 (844 px), jornadas personalizadas no celular, pareamento autenticado capturado, axe sem achados nas 16 rotas.
- PX-025: decisão registrada (adiar).
- Regressões: nenhuma encontrada nos testes. Pessoas: +12 px de altura.
- **Pendentes / não provados:** aparelho real (iOS/Android, teclado virtual, zoom) segue pendente (roteiro atualizado, nenhum teste físico feito); jornadas personalizadas validadas com fixture, não com dados persistidos no banco descartável (a mudança de etapa no CI não foi exercida contra o banco); expiração/recuperação do QR e cancelamento do polling não provados; texto < 14 px restante (164); `globals.css` sem migrar; varredura de comprimento de nomes longos só por CSS (`overflow-wrap`), sem teste dedicado; seleção por checkbox em lote não existe na Central (envio individual), então PX-012 foi tratado no seletor existente.

## GO/NO-GO para PX 05

**GO condicional.** Critérios provados: cadastro em ≤ 3 ações, Perfil −68%, alvos 100%, sem overflow, CI verde, axe limpo nas rotas de fixture. Não provados: aparelho físico, jornadas com dados persistidos, QR expirando. PX 05 não foi iniciada.
