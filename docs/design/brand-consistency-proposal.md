# Padronização da marca Salmo23

Status: **resolvida na branch `launch/smtp-relay-hotfix`** (commit `8cc2030`, "ME 03B brand"): o componente `src/components/brand.tsx` usa o símbolo do Bom Pastor (`public/brand/salmo23/simbolo.png`, selo verde sobre fundo claro, símbolo direto sobre fundo verde), `src/app/icon.png` e `apple-icon.png` substituíram o favicon antigo, os `public/brand-*.svg` de infinito foram removidos e o `proxy.ts` já exclui `brand/`, `icon.png` e `apple-icon.png`.

Conferido na integração `design/landing-final` (hotfix + landing): login, cadastro, recuperar senha, páginas legais, demonstração e landing renderizam o mesmo `Brand`; nenhuma referência ao SVG de infinito resta em `src/`, `public/` ou `docs/`.

Pendente: arquivo vetorial (SVG) do símbolo; os arquivos aprovados são raster e ficam serrilhados acima de ~48 px.
