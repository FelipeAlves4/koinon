# Tokens de design

Valores abaixo descrevem a direção V2. A paleta identitária é preservada; tokens novos são propostas semânticas para adoção gradual. Implementar aliases semânticos sem mudar os componentes existentes até cada fluxo ser verificado.

## Cor

| Papel | Candidato | Uso |
|---|---|---|
| brand.deep | `#102D29` | Identidade, navegação escura |
| brand.emerald | `#258C78` | Marca, gráficos, ênfases grandes |
| brand.mint | `#8DDAB9` | Realce decorativo e gráfico |
| brand.ivory | `#F5F3EB` | Superfície de marca suave |
| brand.gold | `#C9A76A` | Detalhe decorativo |
| bg.canvas | `#FFFFFF` | Canvas primário proposto |
| bg.subtle | `#F5F3EB` | Canvas de apoio |
| surface.default | `#FFFFFF` | Conteúdo elevado |
| surface.muted | `#FAFAF7` | Superfície secundária |
| text.primary | `#182522` | Texto principal |
| text.secondary | `#63716C` | Texto secundário; conferir fundo específico |
| text.inverse | `#FFFFFF` | Texto em superfície escura |
| border.default | `#E2E6E1` | Separação e contorno |
| action.primary | `#176B59` | Ação preenchida proposta; branco = 6,40:1 |
| action.brand | `#258C78` | Acento de marca; branco = 4,12:1, não usar para texto normal AA |
| state.success | `#166534` | Estado positivo; parear com fundo adequado |
| state.warning | `#A16207` | Alerta; avaliar fundo/ícone e texto |
| state.danger | `#B91C1C` | Erro/destruição; texto claro só após validação do par |
| state.info | `#1D4ED8` | Informação; validar em cada superfície |
| ai.accent | `#6D28D9` | Estado específico de inteligência, sem significar sucesso |

Contraste é relação de pares, não propriedade isolada de uma cor. Valores medidos: Deep/Ivory 13,22:1; Emerald/branco 4,12:1; action.primary/branco 6,40:1; Gold/Ivory 2,05:1. WCAG AA requer 4,5:1 para texto normal e 3:1 para texto grande; bordas e estados precisam de avaliação própria. Não declarar conformidade por esta tabela.

## Outros tokens propostos

| Família | Escala inicial | Regra |
|---|---|---|
| Espaço | 0, 4, 8, 12, 16, 24, 32, 40, 48, 64, 80 px | Alinhar padding e gaps a múltiplos de 4 |
| Raio | 4, 6, 8, 12, 16 px; pill | Pequeno em controles, maior em superfícies/marketing |
| Elevação | 0, 1, 2, 3 | Preferir bordas; sombra indica camada, não decoração |
| Foco | 2 px sólido, offset 2 px | Cor contextual com contraste no entorno |
| Overlay | neutro escuro a 40–56% | Verificar legibilidade e preferência do usuário |
| Z-index | base 0, sticky 10, menu 20, overlay 40, dialog 50, toast 60 | Centralizar; não criar valores arbitrários |
| Motion | 100, 120, 150, 200, 240 ms | Por tipo de interação em motion-system.md |
| Charts | brand.emerald + paleta de séries acessível | Rótulos, formas/padrões e legenda; não depender só de cor |

## Dark mode futuro

Consumir roles semânticos (`bg`, `surface`, `text`, `border`, `action`, `state`) em vez de cores literais. Registrar pares em temas separados quando dark mode for projetado. Não ativar seletor, `color-scheme` global nem tema escuro nesta etapa.

## Adoção PX 02 (implementado)

A camada semântica `--k-*` (`src/app/workspace.css`) foi estendida em `src/app/design-system.css` (carregado depois; não é um segundo sistema). Primitivas de marca (`--deep`, `--emerald`, `--mint`, `--ivory`, `--gold`) continuam em `globals.css`.

| Papel | Token | Valor | Observação |
|---|---|---|---|
| Fundo principal / superfície / superfície 2 | `--k-bg-main`, `--k-surface`, `--k-surface-2` | `#f5f6f2`, `#fff`, `#fafaf7` | aliases dos existentes |
| Texto principal / secundário / auxiliar | `--k-text`, `--k-text-muted`, `--k-text-subtle` | `#182522`, `#52645d`, `#5d6e68` | auxiliar 5,1:1 em branco |
| Borda / borda de controle | `--k-border`, `--k-border-control` | `#dce3dc`, `#7b8d85` | controles ≥ 3:1 (WCAG 1.4.11) |
| Ação primária / hover / active | `--k-action`, `--k-action-hover`, `--k-action-active` | `#176b59`, `#105644`, `#0d4638` | branco sobre `--k-action` = 6,40:1 |
| Ação secundária | `--k-action-secondary`, `-hover`, `-active` | `#176b59`, `#e6f1ea`, `#d4e8dc` | |
| Foco | `--k-focus`, `--k-focus-on-dark` | `#916a27`, mint | o dourado da marca tem ~2:1 e não serve como anel |
| Desabilitado | `--k-disabled-bg`, `--k-disabled-text` | `#e6ebe6`, `#5f6f69` | |
| Sucesso / atenção / erro / informação | `--k-success`, `--k-warning`, `--k-danger`, `--k-info` + `-bg` | ver CSS | cada texto pareia com o próprio fundo |
| Espaço | `--k-space-1…16` | 4, 8, 12, 16, 20, 24, 32, 40, 48, 64 | escala de 4 px |
| Controle | `--k-control-h` 40, `--k-control-h-touch` 44 | | toque = `max-width:760px` ou `pointer:coarse` |

Regra: hex só nas definições de token. Contagem reproduzível: `node scripts/ux/hardcoded-colors.mjs <revisão|WORKTREE> <arquivos…>`. PX 02: `central.css` 8 → 0; `workspace.css` 32 → 19 (fora de definições); `globals.css` não migrado (213 em regras), continua na dívida de PX 05/06.
