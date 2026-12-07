# Jornadas de usuário — base para discovery e UX

Jornadas abaixo são hipóteses montadas a partir das rotas atuais e do domínio declarado. Não são pesquisa observada com clientes. O contexto atual não tem clientes reais e os registros são testes.

## Personas por responsabilidade (hipóteses)

- **Secretaria/gestão:** cadastro, segmentação, comunicação e consistência de registros.
- **Pastor/equipe de cuidado:** identificar próximo passo, atribuir responsável e limitar notas sensíveis.
- **Líder de grupo/ministério:** ver apenas equipe/pessoas pertinentes, planejar encontros e atualizar presença.
- **Administrador da plataforma:** configurar organização, acesso e saúde de serviço, sem acesso padrão a prontuário pastoral.
- **Membro/visitante:** eventualmente atualizar dados, conhecer eventos e preferências em uma superfície pública separada.

Validar papéis, linguagem e autoridade de decisão no discovery; não assumir uma igreja média universal.

## 1. Chegada do visitante ao primeiro acompanhamento

**Intenção:** registrar uma visita sem coletar mais dado que o necessário e garantir continuidade humana.

1. Abrir Central de Visitantes/Pessoas e procurar registro existente.
2. Cadastrar nome e dados de contato mínimos, unidade/origem e finalidade de contato.
3. Registrar preferência/consentimento explícito por finalidade.
4. Designar pessoa responsável e data de próxima ação, sem acionar contato automaticamente.
5. Registrar resultado mínimo do acompanhamento e decidir se há relação futura (membro, grupo, nenhum contato).
6. Corrigir ou encerrar o processo com trilha clara.

**Hoje:** cadastro/estado visitante na demo; em produção, pessoa e consentimento via RPC e links de Care existem, mas não há funil unificado demonstrado.

**Riscos:** duplicidade, contato não consentido, excesso de dado pastoral, expor nome em painel amplo.
**Métrica a validar:** tempo para atribuir responsável e proporção de próximos passos concluídos, sem confundir conclusão operacional com resultado espiritual.

## 2. Cuidar de uma pessoa com dado minimizado

**Intenção:** ver contexto suficiente e agir sem disponibilizar nota sensível a todos.

1. Usuário autentica e escolhe organização da qual possui membership ativo.
2. Busca pessoa dentro do escopo autorizado.
3. Confirma unidade, status, preferências e histórico necessário.
4. Registra visita/tarefa/jornada com responsável, data e campo opcional mínimo.
5. Sistema confirma persistência, registra autoria e oferece próximo passo.
6. Permissão de papel/campo define o que é mostrado e o que pode ser editado.

**Hoje:** login, escopo de membership, perfil e RPCs de cuidado estão no código. A auditoria estática não provou que todos os dados sensíveis estão segregados por campo/papel nem verificou políticas em ambiente remoto.

**Critério UX:** vazio contextual; erro recuperável sem perder formulário; ações perigosas reversíveis ou confirmadas; sucessos dependem de resposta real.

## 3. Administrar template e automação sem envio acidental

**Intenção:** preparar comunicação, inspecionar público e simular antes de contratar/ativar canal.

1. Conferir consentimento e template/finalidade.
2. Configurar regra, horário e público com contagem e exemplos minimizados.
3. Pré-visualizar conteúdo e alterar; exigir confirmação de ativação.
4. Simular em ambiente de teste e marcar explicitamente como simulação.
5. Para operação futura, consultar fila, estado por destinatário, falha, opt-out e custo.

**Hoje:** templates e automações no Supabase/RPC; fluxo de simulação; nenhuma evidência de entrega real nesta rota.

**Dependências antes de envio:** provedor, consentimento, idempotência, cancelamento, rate limit, logs sem PII e playbook de falha.

## 4. Começar com a plataforma e importar a base

**Intenção:** chegar ao primeiro valor sem depender de configuração manual ou acesso excessivo.

1. Administrador verifica domínio e cria organização em estado pendente.
2. Envia convite depois que o fluxo existir (hoje informa que não envia convite).
3. Gestor configura unidade/papéis e escolhe jornada prioritária.
4. Importa planilha com preview, mapeamento de colunas, validação e dedupe assistida.
5. Resolve erros e confirma importação; dashboard identifica lacunas de setup.
6. Usuário completa a primeira tarefa com fixture e consulta ajuda.

**Hoje:** cadastro/gestão de organizações e memberships por usuário pré-existente; planos são placeholder, sem preço/billing. Não há wizard de onboarding/importação identificado.

**Métrica a validar:** setup concluído, erros na importação, tempo até primeira tarefa, solicitações ao suporte.

## 5. Organizar grupos, eventos e voluntários (futuro)

1. Gestor cria grupo/equipe, localiza líder e configura visibilidade.
2. Membro aceita participação e mantém preferências.
3. Equipe publica encontro/evento com timezone, espaço e capacidade.
4. Voluntário confirma ou recusa turno; substituição é visível.
5. Check-in deduplicado e acessível; correções mantêm histórico.
6. Após evento, equipe vê presença e próximos passos apropriados.

**Hoje:** seed demo possui eventos, grupos, ministérios, registros e attendance; não há fluxo operacional integrado de produção para este domínio.

**Riscos:** menores, entrega ao responsável, offline, timezone, superlotação, exposição da lista de participantes.

## 6. Membro (futuro, sujeito a decisão)

Ver/atualizar dados próprios, família, agenda, inscrição e comunicação preferida. Requer estratégia de identidade separada para público membro, autorização de autoedição e relacionamento com o workspace. Não está no escopo operacional atual e não deve ser confundido com login administrativo.

## Princípios de instrumentação e teste

- Usar organizações/pessoas fictícias, dados mínimos e gravação consentida.
- Testar pelo menos gestor, líder, colaborador, administrador global e usuário sem membership.
- Verificar leitor de tela/teclado, mobile e falhas de rede; estados de vazio, duplicidade, expiração e sucesso.
- Instrumentar eventos de produto sem armazenar texto pastoral, telefone ou e-mail em analytics.
- Não medir qualidade do cuidado por cliques, scoring ou inferência automatizada.
