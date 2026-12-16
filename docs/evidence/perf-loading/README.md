# Desempenho e espera de carregamento (Salmo23)

Branch `worktree-perf-loading-salmo23`, base 88262ed. Sem deploy, sem merge, sem dados reais.

## Como foi medido (e o que NÃO foi)

- **Ambiente:** Windows 10, Node 24, `next build` + `next start` (produção), Chrome do painel.
- **Backend sintético** (`scripts/perf/fake-supabase.mjs`): HTTPS local que imita Auth e PostgREST com latência fixa por chamada
  (60 ms) e respostas vazias. **Não há dados reais nem Supabase real** neste ambiente (sem Docker/Supabase local).
- Os números abaixo medem **custo de renderização no servidor e número de idas ao banco**, não a latência real de produção.
  Em produção cada "rodada" custa o RTT real até o Supabase (provavelmente maior que 60 ms), então o ganho absoluto tende
  a ser maior; o **número de rodadas em série** é a parte comprovada.
- Reproduzir: `node scripts/perf/fake-supabase.mjs`, `next start -p 3100` com `NEXT_PUBLIC_SUPABASE_URL=https://localhost:54329`,
  `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=x`, `NODE_TLS_REJECT_UNAUTHORIZED=0`; depois `node scripts/perf/measure.mjs`
  (mediana de 7) e `node scripts/perf/timeline.mjs /area`.

## Resultado (mediana de 7, latência simulada 60 ms por chamada)

| Rota | Total antes | Total depois | Mudança | 1º byte antes → depois |
|---|---|---|---|---|
| /area | 626 ms | 424 ms | -32% | 87 → 89 ms |
| /area/pessoas | 613 ms | 477 ms | -22% | 80 → 85 ms |
| /area/cuidado | 596 ms | 426 ms | -29% | 80 → 86 ms |
| /area/jornadas | 529 ms | 398 ms | -25% | 81 → 93 ms |
| /area/comunicacao | 536 ms | 394 ms | -27% | 81 → 91 ms |
| /comunidade | 363 ms | 234 ms | -36% | 85 → 92 ms |
| /platform (não admin) | 281 ms em branco, depois redirect | 1º byte 94 ms com esqueleto | percepção | 280 → 94 ms |

Variação entre execuções: cerca de ±30 ms. O número de consultas é o mesmo; mudou a ordem (rodadas em série):
`/area` ia de 8 rodadas em série (contando o proxy) para 5.

## O que é melhora real e o que é percepção

- **Real (servidor):** menos rodadas em série (aceite legal em paralelo com a sessão, consulta de administrador na mesma rodada
  do contexto, tour em paralelo com o trabalho do dia, jornadas personalizadas na mesma rodada do Cuidado, link de cadastro e
  contagem de arquivados em paralelo com congregações).
- **Percepção:** esqueletos com a moldura real do shell (título, cabeçalho, barra inferior), no formato de cada tela; `/platform`
  e páginas públicas agora têm `loading.tsx` (antes: tela branca até a resposta completa).
- **Robustez:** consultas de dados sem resposta viram erro em 15 s (estado "indisponível"); o esqueleto mostra um aviso com
  "Recarregar a página" após 10 s. Antes, uma consulta pendurada deixava o esqueleto para sempre (>125 s observados).

## Imagens

`antes-celular-espera.jpg` (genérico, sem cabeçalho nem barra inferior), `depois-celular-espera.jpg`, `depois-celular-conteudo.jpg`,
`depois-desktop-espera-cuidado.jpg`, `depois-aviso-lentidao.jpg`.
