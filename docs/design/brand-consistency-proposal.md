# Padronização da marca Salmo23 (proposta)

Status: proposta. Só a landing e as páginas legais públicas usam a marca aprovada (Bom Pastor); o restante do app ainda usa o wordmark provisório com o símbolo de infinito.

## Inventário do símbolo de infinito (atual)

| Onde | Arquivo | Superfície |
|---|---|---|
| Componente `Brand` (SVG de infinito + "Salmo23" em Georgia) | `src/components/brand.tsx` | origem de todos os usos abaixo |
| Login (painel verde + cabeçalho do formulário) | `src/app/login/page.tsx` | autenticação |
| Cadastro, convite, recuperar/redefinir senha | `src/app/cadastro`, `convite/[token]`, `recuperar-senha`, `redefinir-senha` | autenticação |
| Aceite jurídico (painel + cabeçalho) | `src/components/legal/acceptance-card.tsx` | autenticada |
| Meus dados | `src/app/meus-dados/page.tsx` | autenticada |
| Área da igreja (barra lateral) | `src/components/area-shell-client.tsx` | operacional |
| Demonstração (barra lateral) | `src/components/demo-app.tsx` | pública, com aparência do app |
| Favicon | `public/brand-symbol.svg` via `src/app/layout.tsx` | todas |
| Arquivos legados | `public/brand-logo.svg`, `brand-mono.svg`, `brand-symbol.svg` | sem outro uso no código |

Já migrado nesta branch: landing e `src/components/legal/legal-document-page.tsx` (termos, privacidade, cookies, exclusão de dados), via `LandingBrand`.

## Padrão proposto

- **Selo claro (fundos marfim/branco):** símbolo original dourado e marfim sobre um selo verde profundo `#102D29` (raio ~25% do lado, 4 px de respiro interno), com "Salmo23" em Georgia 600 `#102D29`. O cordeiro marfim do arquivo original some se for colocado direto sobre marfim; o selo resolve isso sem recolorir nem alterar a geometria.
- **Superfícies verdes (barras laterais, painel do login, fechamento):** símbolo original direto sobre o verde, sem selo, com o nome em marfim `#F5F3EB`.
- **Tamanhos:** 44 px (cabeçalhos), 32 px (barras laterais compactas), 24 px mínimo.
- **Contraste medido (WCAG 2.x):** nome verde sobre marfim 13,22:1; dourado `#C9A76A` sobre verde 6,45:1; marfim sobre verde 13,22:1. Dourado direto sobre marfim: 2,05:1 (por isso não se usa assim).

## Implementação sugerida (precisa de aprovação, toca áreas fora desta branch)

1. Trocar o miolo de `src/components/brand.tsx` pelo padrão acima (um arquivo, todos os consumidores). Atinge login, cadastro, área e demonstração; por isso não foi feito aqui.
2. Favicon: gerar PNG 32/180/192 a partir do símbolo e apontar `icons` em `layout.tsx`. **Atenção:** `src/proxy.ts` exclui `brand-symbol.svg` do matcher de autenticação; um novo arquivo de favicon precisa entrar nessa exclusão, senão o proxy intercepta a requisição.
3. Pedir ao responsável da marca o arquivo vetorial (SVG) do símbolo. Os arquivos aprovados recebidos são raster (400-464 px) e ficam serrilhados acima de ~48 px.
4. Remover `public/brand-*.svg` legados e atualizar o comentário de `src/lib/brand.ts` ("wordmark provisório").
