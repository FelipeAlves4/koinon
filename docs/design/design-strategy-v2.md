# Estratégia de design — Koinon 2.0

**Status:** direção para validação, não autorização de redesign ou troca global de tokens. Nenhuma interface foi alterada nesta fase.

## Fundamento

Koinon deve parecer uma ferramenta profissional de cuidado e operação comunitária: **acolhedora sem sentimentalismo, confiável sem frieza, tecnológica sem ostentar automação, sofisticada sem sacrificar legibilidade**. Manter o verde profundo/esmeralda e o dourado como memória de marca. Mudar pelo sistema e pela hierarquia, não por uma troca de identidade abrupta.

## Hipótese de posicionamento visual

- **Verde profundo** como estrutura e confiança, em superfícies de navegação com contraste validado.
- **Verde esmeralda** para ação primária e progresso confirmado.
- **Dourado fosco** para acento, foco editorial e sinal de valor; não usar para texto pequeno sobre fundo claro sem medição de contraste.
- **Neutros quentes** para base de leitura e separação de dados; cinzas neutros de alto contraste para controles/densidade.
- **Serif editorial** em títulos pontuais de marca e páginas de entrada; sans de UI consistente em navegação, tabelas e formulários. Não introduzir fonte até provar leitura, peso e impacto de carregamento/CLS.
- **Lucide** permanece como biblioteca de ícones; ícone acompanha rótulo em navegação crítica. Não misturar famílias sem caso documentado.

## Princípios

1. **Cuidado como trabalho claro:** responsável, contexto e próximo passo juntos; sem transformar pessoas em lead score.
2. **Ação progressiva:** mostrar o mínimo necessário e revelar detalhes no contexto.
3. **Densidade sob controle:** listas com escaneabilidade, filtros compreensíveis e densidade configurável apenas após pesquisa.
4. **Estado explícito:** real, demonstração, rascunho, simulação, envio pendente e conclusão têm rótulos inequívocos.
5. **Privacidade visível:** nome da organização, alcance e papel aparecem em contexto de consulta; informação pastoral é minimizada.
6. **Elegância funcional:** bordas, espaços, tipo e gráficos servem à orientação; evitar decoração em dado operacional.
7. **Responsividade sem perda de tarefa:** mesma ação principal disponível em mobile; tabelas e painéis adaptam estrutura em vez de encolher texto.
8. **Acessibilidade como critério de aceitação:** WCAG 2.2 AA alvo, testada automaticamente e por teclado/leitor de tela/pessoas quando possível; não fazer claim de conformidade só por lint.

## Navegação e chrome do produto

- **Sidebar:** manter navegação primária por domínio; separar “Em breve” de link funcional sem induzir clique. Considerar grupos expansíveis (Pessoas e cuidado; Vida comunitária; Gestão) só após card sorting. Colapso desktop é hipótese, deve oferecer tooltip/aria-label e estado persistente acessível.
- **Header:** mostrar igreja/unidade ativa, caminho atual e ações contextuais. Troca de organização deve exigir contexto claro e preservar validação de autorização no servidor.
- **Busca global:** direção futura para busca federada e autorizada, com filtros e escopo visível; só implementar quando indexação, ranking, permissões de campo, auditabilidade e minimização estiverem definidas. Não incluir prontuário por padrão.
- **Mobile:** navegação curta para áreas frequentes; demais rotas em menu com rótulo e indicador ativo. Safe area e teclado virtual nos formulários; sem hover como affordance única.

## Padrões por componente

- **Busca/tabela:** filtros com “limpar”, quantidade, ordenação explicitada, paginação estável, cabeçalho semântico, vazio contextual. Mobile: lista rotulada ou tabela com rolagem interna anunciada.
- **Dashboard:** cada KPI deve declarar período, fonte e significância e abrir a ação/lista relacionada. Sem gráficos decorativos ou dados ausentes como zero.
- **Formulário:** label persistente, descrição/erro ligados, valor preservado após erro, validação de cliente apenas como conveniência e servidor como autoridade. Consentimento é por propósito, explícito e revisável.
- **Kanban:** mudança por menu/select acessível como alternativa ao drag; estado atual e responsável permanecem legíveis; confirmar mudanças que afetem equipe/contato.
- **Modal/drawer:** Radix atual permanece opção preferida, foco preso/restaurado, Escape, descrição e botões nomeados; usar página se a tarefa exigir contexto extenso.
- **Notificação:** sucesso somente após persistência confirmada; erro não desaparece automaticamente; anúncio por live region sem interrupção excessiva.
- **Microinteração:** feedback rápido e não bloqueante; sem movimento contínuo em tabelas; `prefers-reduced-motion` e pointer gating obrigatórios.
- **Tema escuro:** pesquisa técnica futura, não simples inversão. Definir tokens pareados, estado persistente, contraste gráfico e abordagem de portais. Não iniciar antes de estabilizar semântica dos tokens.

## Processo de validação

1. Confirmar o `DESIGN.md`, `UX-CONTRACT.md` e guias atuais como baseline; distinguir propostas ainda não aprovadas.
2. Entrevistar e observar tarefas reais de rotina com dados fictícios/anonimizados.
3. Prototipar uma tela por vez: dashboard operacional, pessoas, cuidado e onboarding.
4. Testar 320/390/768/1024/1280 px, zoom 200%, teclado, leitor de tela, estados vazios/erro/loading e dados extremos.
5. Medir contraste WCAG, targets AA e foco; medir CLS/bundle se tipografia ou gráficos mudarem.
6. Aprovar tokens, atualizar spec, adicionar testes/Storybook (se escolhido) e migração por componente, com screenshot baseline versionada limpa.

## Ideias candidatas para avaliação, sem aprovação

Grupos de sidebar por tarefas; escopo de tenant persistente no header; inbox unificada de próximas ações; painel de contexto compacto da pessoa; paleta compacta com superfícies suaves; modo escuro acessível; command/search palette somente após governança. Cada item precisa de pesquisa, compatibilidade de arquitetura e medida de impacto; nada autoriza implementação nesta fase.
