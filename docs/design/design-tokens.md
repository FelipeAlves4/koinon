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
