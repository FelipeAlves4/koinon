# Visualização de dados

Recharts é a biblioteca já usada no projeto; preservar enquanto atender às necessidades e medir antes de adicionar outra.

- KPI mostra nome, valor, unidade e período; comparação só quando a base equivalente existe.
- Séries temporais declaram intervalo, granularidade, lacunas e fuso. Não tratar dado ausente como zero.
- Barras começam em zero quando representam magnitude, salvo razão analítica explicada.
- Distribuições incluem total/contexto; legenda é próxima ao gráfico e séries têm nomes claros.
- Tooltip não é o único acesso ao valor; manter dados essenciais em texto/tabela e leitura por teclado quando interativo.
- Usar contraste e estilos além de cor (rótulo, padrão ou forma); não inventar valores demo apresentados como reais.
- Formatar número com `Intl.NumberFormat('pt-BR')`; moeda inclui BRL/unidade; datas seguem `pt-BR` e timezone do evento.
- Sem dados: explicar indisponibilidade/ausência; não desenhar gráfico vazio enganoso.
- Testar valores extremos, longos, nulos, negativos quando válidos, muitas categorias e mobile.
