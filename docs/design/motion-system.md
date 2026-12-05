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

Valores são alvos iniciais, refináveis após teste de interação. Evitar partículas contínuas, cursor customizado, 3D, parallax sem propósito, animações decorativas longas e animação que desloca conteúdo durante digitação.
