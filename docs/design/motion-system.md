# Sistema de movimento

Movimento confirma ação, revela relação espacial ou comunica progresso. Não deve atrasar trabalho repetido. Use `prefers-reduced-motion: reduce`; reduzir transições não essenciais a zero ou a mudanças instantâneas, mantendo indicação de estado.

| Uso | Duração de referência | Regra |
|---|---:|---|
| Feedback de botão | 100 ms | cor/pressão sutil, sem deslocamento que mova o alvo |
| Hover/focus | 120 ms | somente em dispositivos que suportam hover; foco sempre imediato e visível |
| Menu/dropdown | 150 ms | opacidade/pequeno deslocamento; fechar sem atraso |
| Modal/toast | 200 ms | entrada e saída discretas; mensagem acessível independente da animação |
| Drawer/sidebar | 240–250 ms | movimento curto; manter controle de foco e scroll |
| Loading/skeleton | sem animação contínua por padrão | preferir estado estático; respeitar redução de movimento |
| Layout/drag | responsivo ao gesto | sem spring exagerado; rota alternativa por teclado/toque |

## Easing proposto

Tokens abaixo são proposta de engenharia, ainda não homologados por testes de percepção. Use transições CSS sem dependência de runtime:

| Token | Curva | Uso |
|---|---|---|
| `--ease-standard` | `cubic-bezier(.2, 0, 0, 1)` | feedback, hover e mudança curta de estado |
| `--ease-enter` | `cubic-bezier(0, 0, .2, 1)` | entrada de menu, toast e superfície |
| `--ease-exit` | `cubic-bezier(.4, 0, 1, 1)` | fechamento rápido de menu e camada |
| `--ease-linear` | `linear` | progresso visual determinístico que representa tempo real |

Não aplicar curva de entrada à saída, atrasos intencionais ou animação de progresso indeterminada apresentada como dado. Para gesto direto, acompanhar o ponteiro em vez de interpolar com easing.

Implementação futura deverá definir `@media (prefers-reduced-motion: reduce)` centralmente. Remover movimentos não essenciais e manter feedback instantâneo de estado; não tornar informação dependente da animação.

Valores são alvos iniciais, refináveis após teste de interação. Evitar partículas contínuas, cursor customizado, 3D, parallax sem propósito, animações decorativas longas e animação que desloca conteúdo durante digitação.
