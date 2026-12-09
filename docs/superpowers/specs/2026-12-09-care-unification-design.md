# Cuidado Pastoral unificado — desenho (aprovado em 2026-12-09)

## Intenção
A página de Cuidado mostra o quadro legado de seis etapas e as jornadas personalizadas lado a lado, e os indicadores só contam o legado (`journeys.definition_version_id is null`). Quem insere uma pessoa numa jornada personalizada vê "Em acompanhamento" em zero. Objetivo: uma experiência operacional única, com a jornada personalizada como principal, sem novo motor de jornadas.

## Metas
- Cabeçalho único; abas **Acompanhamentos**, **Tarefas** e **Histórico**.
- Indicadores corretos com jornadas legadas e personalizadas, cada um com unidade declarada.
- Visão selecionável: jornadas personalizadas (padrão; lista e quadro) ou acompanhamento legado.
- Tarefas: criar, concluir, cancelar; vínculo opcional com jornada legada **ou** personalizada.
- Totais nunca incorretos quando a consulta falha ou é truncada.

## Não metas / antimetas
- Nenhum motor, RPC, migration, disparo, integração, deploy ou merge.
- Concluir jornada personalizada nunca vira "integração"; a taxa de integração existe só na visão legada.
- Nenhuma contagem duplicada: pessoa que está nos dois acompanhamentos conta uma vez em "Pessoas em acompanhamento".

## Unidades dos indicadores
| Indicador | Unidade | Fonte |
|---|---|---|
| Pessoas em acompanhamento | pessoas únicas (união) | jornadas personalizadas abertas + legadas não integradas |
| Novos visitantes (30 dias) | pessoas | `people.status = visitante` criadas nos últimos 30 dias |
| Tarefas pendentes | tarefas | contagem exata no banco (`status = pendente`) |
| Tarefas atrasadas | tarefas | contagem exata (`pendente` e prazo anterior a hoje) |

Abaixo do primeiro: "X em jornadas personalizadas · Y no acompanhamento legado · Z nos dois". Consulta indisponível: "—". Consulta truncada (500 abertas): "pelo menos N" e aviso.

## Decisões de arquitetura
- Sem migration: `save_care_task` já valida só organização e pessoa, então aceita `journey_id` de jornada personalizada. Limitação a documentar: a tarefa liga à jornada, não à etapa, e a tela não edita tarefa já criada.
- Histórico usa o que já é consultado: jornadas personalizadas encerradas (até 100) e tarefas concluídas/canceladas.
- Gestores veem as três abas; quem não gerencia pessoas vê só o legado (como hoje).

## Abordagens consideradas
1. **Abas na página existente, reaproveitando `JourneyInstances` e o quadro legado extraído** (escolhida): menor risco, mantém testes e CSS.
2. Reescrever tudo num componente novo: duplica regras já testadas.
3. Migrar legado para jornada personalizada: é novo motor e exige migration; fora de escopo.
