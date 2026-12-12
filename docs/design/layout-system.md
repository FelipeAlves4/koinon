# Sistema de layout

## Grid e largura

- Base móvel fluida com gutters de 16 px; tablet 24 px; desktop 32 px.
- Content wrapper editorial até 1180 px (padrão atual `.wrap`); superfícies de dados podem chegar a 1500 px quando a tarefa precisa de colunas.
- Grelhas usam `minmax(0, 1fr)` e filhos flex/grid usam `min-width: 0`.
- Breakpoints alinhados à configuração Tailwind 4: sm 40rem, md 48rem, lg 64rem, xl 80rem, 2xl 96rem. CSS existente usa vários limites em px (430–1150); normalizar por etapas e validar componentes.

## Workspace

Sidebar atual da área autenticada: 248 px; proposta: faixa 240–256 px expandida e 64–72 px recolhida apenas se houver ícones nomeados e navegação acessível. Header operacional mantém contexto da organização e ação global. Breadcrumbs orientam profundidade, não repetem título. Page header agrupa título, descrição e ações principais; toolbar agrupa busca, filtros e modos da mesma coleção.

Conteúdo desktop usa padding vertical de 24–32 px, área útil com largura restrita e layouts específicos de módulo. Mobile usa navegação persistente atual como base, gutters de 16 px e padding inferior que respeita a barra fixa e safe area. Para ações de tarefa, manter controles visíveis sem rolagem horizontal de página.

## Tabelas e densidade

Altura de linha confortável de 44–52 px; cabeçalhos identificam coluna; números alinhados à direita com tabular numerals. Em mobile, escolha explicitamente entre rolagem horizontal rotulada, linhas empilhadas com rótulo ou lista compacta. Nunca ocultar a informação essencial. Filtros devem permanecer relacionados à tabela e estados de filtragem devem ser anunciados.

## Marketing e administração

Marketing usa wrapper editorial e mais espaço entre seções, sem comprometer leitura móvel. Administração global mantém mesma base de conteúdo/controles do Workspace, com rótulos de escopo explícitos e layouts densos apenas em tabelas operacionais. Evitar empilhar cartões para cada dado: agrupar por tarefa e usar divisórias quando bastarem.

## PX 03: composição responsiva

Regra usada: no celular o layout muda por **organização do conteúdo**, não por redução de fonte ou de área de toque. A mesma árvore de DOM serve desktop e celular (sem renderizar duas versões); o que muda é CSS e, quando necessário, um controle extra escondido no desktop (botões de etapa do Cuidado). Ordem visual diferente da ordem do DOM só foi usada em blocos não interativos (indicadores do Cuidado). Ver `docs/design/product-experience-03.md`.
