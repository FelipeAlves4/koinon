# Importação de pessoas por planilha

## Intenção

A igreja já tem uma planilha de membros. Redigitar trava a venda. O gestor envia a planilha e sai com as pessoas cadastradas.

## Objetivos e limites

- Aceita `.xlsx` e `.csv`, até 2.000 linhas, só para gestor ativo da organização.
- Campos: nome (obrigatório), telefone, e-mail, situação (`membro`/`visitante`), congregação, data de nascimento, "não receber WhatsApp".
- Não atualiza nem apaga cadastro existente. Não importa arquivados, famílias ou histórico.
- Importar **não** dispara as automações de "novo membro" nem "novo visitante", nem agora nem quando a autorização mudar depois.
- Não envia nenhuma mensagem. Não há envio de teste, flag ou migration aplicada em ambiente hospedado.

## Autorização de WhatsApp (decisão do usuário, 2026-12-23)

- A opção "Estas pessoas autorizam receber mensagens da igreja pelo WhatsApp" vem **marcada**. Vale para as três finalidades (`acolhimento`, `eventos`, `comunicados`) de quem tem telefone.
- O gestor pode desmarcar a lista toda ou linhas na prévia; a coluna "não receber" da planilha já vem desmarcada. Depois, muda na ficha.
- Fica registrado quem importou, quando, o arquivo e que a autorização veio da importação.
- Risco informado e aceito pelo usuário: a pessoa pode não ter concordado (LGPD; denúncia ou bloqueio do número). Mensagens programadas ainda não enviadas podem alcançar os importados (rotinas semanais usam lista própria e não os incluem); a tela final avisa.

## Fluxo

1. Pessoas → **Importar planilha** (janela). Baixar modelo CSV ou escolher o arquivo.
2. Colunas: o sistema sugere o campo de cada uma; o gestor corrige. Escolhe situação e congregação padrão para o que a planilha não trouxer.
3. Prévia: **prontas**, **com erro** (motivo) e **possíveis repetidas** (mesmo telefone ou e-mail, já cadastrado ou na própria planilha). Repetidas ficam de fora salvo marcação.
4. Importar. Resumo com quantas entraram e um CSV das que ficaram de fora.

## Abordagens consideradas

| Abordagem | A favor | Contra |
|---|---|---|
| **Ler o arquivo no navegador, gravar por RPC em lote (escolhida)** | O arquivo não sai do computador; prévia imediata; uma transação por lote | Uma dependência para `.xlsx` |
| Enviar o arquivo ao servidor | Uma só implementação de leitura | Guarda/trafega planilha com dados pessoais; limite de corpo da server action |
| Chamar `save_person_checked` linha a linha | Sem migration | 2.000 idas ao banco; sem marca de importado, dispara as automações |

## Partes decididas

- Leitura no navegador: `read-excel-file` (MIT) para `.xlsx`; leitor próprio para CSV (`;` ou `,`, UTF-8 com recurso a Windows-1252).
- Banco: `people.imported_at`, `people.birth_date`, tabela `people_imports` (auditoria e idempotência), RPC `import_people`; os dois gatilhos de automação ignoram pessoa importada.
- Data de nascimento aparece e se edita na ficha da pessoa.

## Livre para quem implementa

Textos auxiliares, disposição dentro da janela e nomes internos não citados no plano.
