# Experiência de IA — Koinon Intelligence

## Estados honestos

1. Mensagem do usuário aparece distinta da resposta do agente.
2. Processamento/streaming só é mostrado se a infraestrutura realmente transmitir; Connect atual tem retorno síncrono, então usar estado de processamento observado.
3. Consulta apresenta os dados e o escopo autorizado que foram consultados.
4. Resultado estruturado identifica fonte, período, unidade, limitações e ação seguinte.
5. Operação sensível descreve efeito e aguarda confirmação explícita; pendente não significa executada.
6. Conclusão só aparece depois de confirmar o resultado da ferramenta/banco.
7. Falha identifica o que não foi concluído e oferece retentativa/cancelamento seguro; idempotência deve preservar a mesma chave quando exigido.

## Conteúdo e interface

Mensagens do usuário e agente têm rótulo acessível e agrupamento de conversa. Atualizações usam live region com parcimônia. Ferramentas mostram nome, resumo de entrada relevante, estado (aguardando, em curso, concluída, falhou ou cancelada) e resultado factual. Operações pendentes exibem prazo quando houver dado real. Retry e cancelar são ações separadas.

Não inventar percentual de confiança, dados de consulta, sucesso, streaming, fonte ou raciocínio interno. Separar claramente texto gerado, dados efetivamente consultados e ação efetivamente executada. Nunca simular efeitos externos. Respeitar autorização, minimização de dados e contrato funcional existente.
