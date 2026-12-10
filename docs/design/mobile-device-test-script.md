# Roteiro de teste em aparelho real (Android e iOS)

Status: **pendente**. Nenhum teste em aparelho real foi feito até a PX 03. Emulação de viewport no Playwright não substitui este roteiro. Use somente dados sintéticos (ambiente local ou de teste), nunca dados reais de membros, e não envie mensagens reais.

## Preparação
- Aparelhos: um Android (Chrome) e um iPhone (Safari). Registre modelo, sistema e navegador.
- Ambiente: build local ou de teste com os dados sintéticos do CI. Entre como gestor da organização Alfa sintética.
- Anote para cada item: **OK / Falhou / Não se aplica**, e uma captura quando falhar.

## Roteiro

| # | Área | O que fazer | Resultado esperado |
|---|---|---|---|
| 1 | Navegação com uma mão | Em Visão geral, alcançar Pessoas, Cuidado e Mais só com o polegar | Os quatro botões da barra inferior ficam ao alcance; estado ativo claro |
| 2 | Menu Mais | Abrir Mais, ir a Comunicação, voltar; fechar com o botão e tocando fora | A folha abre de baixo, mostra todos os módulos, fecha sem perder a posição |
| 3 | Safe area | Em aparelho com barra de gestos/notch, rolar até o fim de uma tela | A barra inferior não cobre o último conteúdo nem os botões; nada atrás do notch |
| 4 | Teclado virtual | Em Pessoas > Nova pessoa, tocar em cada campo | O campo focado fica visível acima do teclado; a barra inferior não sobe sobre o campo; a página não dá zoom (iOS) |
| 5 | Zoom automático (iOS) | Tocar em campos de texto, selects e busca | **Nenhum zoom automático** (campos de 16 px) |
| 6 | Cadastro de visitante | Preencher e enviar um visitante sintético | Erros aparecem junto do campo, foco vai ao primeiro erro, sucesso é anunciado |
| 7 | Cuidado Pastoral | Abrir Acompanhamento legado; trocar de etapa pelos botões; mover uma pessoa pelo seletor do cartão | Sem rolagem lateral; todas as seis etapas alcançáveis; a mudança aparece na etapa nova |
| 8 | Perfil individual | Abrir uma pessoa; tocar em cada seção da barra fixa; rolar | A barra de seções fica no topo ao rolar; cada âncora leva à seção; sem sobreposição do conteúdo |
| 9 | Pareamento simulado | Central > Conexões > Parear, em tela pequena | QR marcado como simulado; botão "Concluir pareamento simulado" visível sem rolar (360×640); fechar devolve o foco |
| 10 | Rolagem | Rolar listas longas e a Visão geral | Rolagem suave, sem rolagem lateral, sem "puxar para atualizar" inesperado |
| 11 | Modais | Abrir e fechar o pareamento e o diálogo de nova tarefa | Cabem na tela, rolam por dentro, botão fechar com 44 px |
| 12 | Demo | Abrir `/demo/admin`; usar Mais para alcançar Configurações; usar Restaurar dados | Todas as seções alcançáveis; seletores compactos |
| 13 | Orientação e zoom | Girar o aparelho e dar zoom de 200% na Visão geral | Conteúdo reflui sem cortar nem exigir rolagem lateral |
| 14 | Cadastro rápido (PX 04) | Na Visão geral tocar "Novo visitante"; digitar nome e telefone; salvar; tocar "Cadastrar outro visitante" | Abre direto, nome com foco, teclado numérico no telefone, confirmação visível acima do teclado, sem zoom |
| 15 | Perfil por seção (PX 04) | Abrir uma pessoa; tocar cada seção da barra; usar Voltar do navegador | Uma seção por vez, Voltar retorna à anterior, sem rolagem lateral |
| 16 | Jornadas personalizadas (PX 04) | Cuidado > Jornadas personalizadas > Quadro; trocar de etapa pelos botões | Uma etapa por vez, botões de 44 px, sem rolagem lateral |
| 17 | Seleção de destinatário (PX 04) | Central > Mensagens: finalidade, busca e destinatário | Contagem de elegíveis anunciada, telefone não aparece |

## Registro
Preencha em `docs/evidence/product-experience-03/device-results.md` (crie o arquivo) com data, aparelho, versão, resultado por item e capturas. Enquanto isso não existir, qualquer afirmação como "zoom do iOS resolvido" ou "validado em aparelho" é **não comprovada**.
