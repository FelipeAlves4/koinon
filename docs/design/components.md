# Contratos de componentes

Compatibilidade primeiro: estender `Button`, `Dialog` e padrões atuais; Radix controla diálogo acessível. `UX-CONTRACT.md` continua sendo o contrato de comportamento específico dos fluxos.

| Componente | Variantes e uso | Estados/comportamento e acessibilidade |
|---|---|---|
| Button | primário, secundário, ghost, destrutivo; padrão 40–44 px, compacto ≥32 px, ícone quadrado | texto/ícone com nome acessível, foco visível, disabled, busy anunciado, uma ação primária por contexto |
| Icon button | somente ação frequente | alvo ≥24 px AA (preferir 40–44); nome acessível, tooltip complementar |
| Input/textarea | texto, email, senha; ajuda e erro | label persistente, `aria-describedby`, erro ligado ao campo; não depender de placeholder |
| Select/combobox | manter nativo onde UX-CONTRACT prevê; combobox para busca real | teclado, nome/seleção anunciados, opção vazia e estado loading |
| Date picker | manter input nativo atual | formato esperado, teclado, limites e timezone explícitos |
| Checkbox/radio/switch | seleção múltipla, única e binária | label clicável; switch apenas para preferência imediata; estado expresso em texto |
| Table/pagination | dados ordenados, selecionáveis quando necessário | cabeçalhos semânticos, ordenação anunciada, página/resultados, empty/loading/error |
| Filter | chips, select ou intervalo conforme conjunto | filtros aplicados removíveis, limpar filtros, preservar contexto |
| Tabs | alternância entre painéis relacionados | padrão teclado WAI-ARIA; usar links para navegação de página |
| Dialog/drawer | Dialog Radix; drawer em tarefa contextual larga | título/descrição, foco contido/restaurado, Escape salvo operação crítica justificada |
| Dropdown/tooltip | ação contextual / descrição curta | teclado, foco e hover; tooltip nunca contém informação indispensável |
| Toast | confirmação breve; erros persistentes ficam na página | live region polida/assertiva conforme severidade; texto não depende de cor |
| Badge/avatar | estado/identificação auxiliar | status sempre textual; imagem alternativa conforme contexto |
| Card/panel | grupo funcional independente | heading e ações alinhadas; evitar card dentro de card sem relação de contenção |
| Chart | série e período concretos | título, unidade, legenda, descrição e alternativa em tabela quando dados forem importantes |
| Kanban | fluxo por coluna | oferecer select/ações de teclado como Care existente; drag é atalho, não único caminho |
| Empty/skeleton/error | sem dado, aguardando, falha recuperável | empty explica próximo passo; skeleton mantém dimensões; erro explica recuperação |

## Regras transversais

Estados: default, hover, focus-visible, pressed, disabled e busy quando aplicável. Mobile não remove ações; reordena ou move para menu rotulado. Não usar ícone isolado sem nome. Campos e filtros devem persistir valor/erro conforme a tarefa. A superfície e a borda devem ser tokens semânticos. Variantes adicionais exigem caso de uso real e justificativa.
