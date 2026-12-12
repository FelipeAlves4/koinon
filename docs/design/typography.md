# Tipografia

## Estado atual e proposta

O sistema usa Arial/Helvetica para corpo/controles e Georgia/Times para títulos/marca. `next/font` não está configurado no layout raiz. A combinação Fraunces (display) + Geist (UI) + Geist Mono (dados técnicos) pode reforçar o contraste editorial/produto, mas fica como hipótese até comparação de legibilidade, arquivos/bytes, cache e CLS. Next.js local documenta self-hosting com `next/font` para otimização e estabilidade; avaliar com a versão instalada antes de adotar. Não carregar fonte remotamente no cliente.

## Escala proposta (desktop / responsiva)

| Papel | Tamanho / entrelinha | Peso | Espaçamento |
|---|---|---|---|
| Display | 56/62; reduzir com clamp até 40/46 | 500–600 | -0,035em |
| H1 | 40/48; mobile 32/38 | 600 | -0,025em |
| H2 | 32/40; mobile 26/34 | 600 | -0,02em |
| H3 | 24/32 | 600 | -0,01em |
| H4 | 18/26 | 600 | 0 |
| Body | 14–16/22–24 | 400 | 0 |
| Label | 13–14/20 | 500–600 | 0 |
| Caption | mínimo 12/16 | 400–500 | 0 |
| Métrica | 28–36/1.2 | 600 | tabular |
| Mono | 12–14/20 | 400–500 | tabular |

Evitar body operacional abaixo de 14 px; caption abaixo de 12 px apenas por necessidade demonstrada. Títulos podem manter serif editorial; tabelas, controles e métricas usam sans clara. Números tabulares para colunas, contadores e métricas. Definir pesos disponíveis em vez de sintetizar muitos pesos.

## Validação antes da troca

Comparar a mesma página de landing, workspace e login com Georgia/Arial e Fraunces/Geist, nos tamanhos móveis e desktop, a 100% e 200% de zoom. Verificar acentos pt-BR, quebras, largura de tabela, fallback, bytes transferidos, pré-carregamento necessário e CLS medido. Manter stack atual até revisão e medidas aprovarem a mudança.

## Escala PX 02 (implementada como tokens)

Georgia (títulos) e Arial (texto) permanecem; sem nova família. Tokens `--k-fs-*` em `design-system.css`: título de página `clamp(28px,4vw,40px)`, título de seção 20 px, subtítulo/leitura 16 px, operacional/rótulo 14 px, ajuda e erro 13 px, metadado 12 px (só selos e carimbos), indicador 32 px; altura de linha 1,55 (leitura) e 1,25 (títulos). **Campos a 16 px** em tela de toque (`max-width:760px` ou `pointer:coarse`); a 14 px no desktop com mouse. O zoom automático do iOS **não foi testado em aparelho**. O zoom do navegador não é bloqueado.
