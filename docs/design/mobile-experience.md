# Experiência mobile

## Padrões

- Projetar a tarefa principal para 320–430 px antes de ajustar detalhes; verificar também tablet e desktop.
- Padding lateral inicial 16 px e safe areas com `env(safe-area-inset-*)` em controles fixos.
- Navegação atual do workspace é ponto de partida; manter nomes, estado ativo e scroll horizontal utilizável por teclado/toque. Não esconder ação sem alternativa.
- Ações principais têm alvo confortável; formulários usam teclado e autocomplete apropriados e não perdem valores no erro.
- Tabelas escolhem conscientemente entre rolagem contida, itens empilhados ou lista; nunca criar overflow horizontal na página.
- Drawer/modal respeita viewport dinâmica, safe area e teclado virtual; CTA permanece acessível e foco visível.
- Kanban oferece mudança de estado em select/ações convencionais, sem exigir arrastar.
- Evitar hover como único acesso, microtexto, alvos adjacentes e toolbars que comprimem título/ação.

## Revisão

Usar screenshots existentes como evidência de linha de base somente após conferir sua proveniência e alterações locais. Medir `scrollWidth` versus `innerWidth`, validar teclado virtual, zoom, orientação e dispositivos reais quando disponíveis. Não substituir screenshots modificados sem revisar a alteração em andamento.
