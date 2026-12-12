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

## PX 03 (2026-12-10): navegação e composição no celular

- **Barra inferior:** Início, Pessoas, Cuidado e **Mais** (4 destinos). Comunicação, Jornadas, Automações, Connect (quando habilitado), conta e organização ficam no Mais, que abre o menu completo como folha inferior (mesmo `Dialog` do Radix, sem segundo sistema). Cinco destinos não cabem a 320 px com rótulos legíveis de 12 px ("Comunicação" não cabe em 64 px). Módulos prioritários: até dois toques.
- **Foco:** o Mais devolve o foco ao botão ao fechar; o botão do cabeçalho some no celular para não duplicar o menu.
- **Conteúdo e barra:** `.area-content` reserva `88px + safe-area-inset-bottom` embaixo; a barra usa `safe-area-inset-bottom`.
- **Cuidado:** no celular o quadro vira "uma etapa por vez": seis botões de etapa com contagem, lista vertical de cartões, seletor de etapa no próprio cartão (alternativa ao arrastar). Mesmos dados e mesma operação do quadro do desktop, que não mudou.
- **Perfil:** a barra de seções fica fixa no topo (um toque para qualquer seção); todas as seções e âncoras continuam. Não se adotou "uma seção por vez" (ver `product-experience-03.md`).
- **Pareamento:** folha inferior com a ação principal fixa no rodapé; QR menor.
- **Roteiro em aparelho real:** [mobile-device-test-script.md](mobile-device-test-script.md) (**pendente**).
