import type { LegalVersion } from "../types";

/**
 * Minuta da Política de Privacidade. Descreve o que o sistema faz hoje (ver docs/legal/01-inventario-de-dados.md).
 * O que ainda não está habilitado é dito como tal; o que depende da empresa ou do jurídico é `pending`.
 */
export const PRIVACY_0_1_0: LegalVersion = {
  document: "privacy",
  version: "0.1.0",
  status: "draft",
  effectiveDate: null,
  material: true,
  summary: "Minuta inicial para revisão jurídica. Não está em vigor.",
  sections: [
    {
      id: "responsaveis",
      title: "1. Quem é responsável pelos dados",
      blocks: [
        { type: "p", text: "O Salmo23 atua em dois papéis, conforme o dado:" },
        { type: "ul", items: [
          "Dados de pessoas cadastradas por uma igreja (membros, visitantes, famílias, acompanhamentos, comunicações): a igreja é a controladora, decide por que e como usar esses dados, e o Salmo23 atua como operador, tratando-os em nome dela e conforme suas instruções.",
          "Dados da conta de quem usa a plataforma (login, vínculos com organizações, aceites, registros de segurança) e os relativos à contratação: o Salmo23 é o controlador.",
        ] },
        { type: "pending", text: "Identificação do controlador (razão social, CNPJ, endereço) e do encarregado pelo tratamento de dados (nome e contato): a ser informada pela empresa antes da publicação." },
      ],
    },
    {
      id: "dados",
      title: "2. Dados que tratamos",
      blocks: [
        { type: "table", head: ["Categoria", "Exemplos"], rows: [
          ["Conta e autenticação", "E-mail, identificador da conta, vínculos e papéis em organizações, sessão de acesso."],
          ["Pessoas cadastradas pela igreja", "Nome, telefone/WhatsApp, e-mail, data de nascimento (opcional), situação (membro, visitante ou arquivado), congregação, grupo familiar, origem do cadastro."],
          ["Cuidado pastoral", "Jornadas e etapas de acompanhamento, responsáveis, tarefas e histórico de contatos."],
          ["Comunicação", "Preferências de contato por finalidade, mensagens preparadas e enviadas, estado de entrega e respostas recebidas pelo WhatsApp."],
          ["Cadastro público por QR ou link", "Dados que a pessoa preenche no formulário da igreja e a confirmação de contato, quando marcada."],
          ["Registros de segurança e auditoria", "Registros de ações relevantes (quem fez o quê e quando), aceites de documentos e tentativas de acesso."],
          ["Preferências do navegador", "Escolhas de cookies e preferências de exibição, conforme a Política de Cookies."],
        ] },
        { type: "p", text: "Não coletamos dados de pagamento por cartão. O pagamento por Pix é tratado conforme as condições comerciais." },
        { type: "p", text: "Importação por planilha. O gestor da igreja pode cadastrar várias pessoas de uma vez, a partir de um arquivo Excel (.xlsx) ou CSV:" },
        { type: "ul", items: [
          "Os dados aproveitados são nome, telefone, e-mail, situação (membro ou visitante), congregação, data de nascimento e a resposta sobre WhatsApp. Só o nome é obrigatório na planilha.",
          "O arquivo é lido no navegador e não é enviado nem guardado. Colunas que o gestor não relaciona a esses dados não são enviadas.",
          "Antes da confirmação, os telefones e e-mails das linhas sem erro são enviados ao servidor para apontar cadastros que já existem. Essa conferência não grava nada.",
          "Ao confirmar, as pessoas selecionadas são cadastradas na organização, para a gestão da comunidade pela igreja, e marcadas como cadastro importado. Elas não recebem mensagem automática de boas-vindas, mas podem ser incluídas em envios programados depois, se autorizadas.",
          "O sistema guarda um registro de cada importação (nome do arquivo, quem importou, quando, quantidades, se o gestor declarou a autorização e o número e o motivo das linhas recusadas na gravação) e o histórico de cada cadastro criado. Não há exclusão automática desses registros.",
        ] },
      ],
    },
    {
      id: "sensiveis",
      title: "3. Dados pessoais sensíveis",
      blocks: [
        { type: "p", text: "A condição de membro ou visitante de uma igreja, a participação em jornadas de acompanhamento pastoral e informações semelhantes revelam convicção religiosa. São dados pessoais sensíveis (LGPD, art. 5º, II e art. 11) e recebem tratamento mais restrito:" },
        { type: "ul", items: [
          "Acesso limitado por organização e por papel; uma organização não vê os dados de outra.",
          "Não usamos o legítimo interesse como base para tratar dados sensíveis.",
          "Não usamos esses dados para publicidade nem os vendemos.",
        ] },
        { type: "pending", text: "Hipótese legal do art. 11 aplicável a cada tratamento sensível (por exemplo, consentimento específico ou outra hipótese cabível à atividade da igreja): a validar pelo jurídico, com a igreja controladora." },
      ],
    },
    {
      id: "finalidades",
      title: "4. Finalidades e bases legais",
      blocks: [
        { type: "p", text: "Cada tratamento tem uma finalidade. As bases abaixo são propostas e dependem de validação jurídica antes da publicação." },
        { type: "table", head: ["Tratamento", "Finalidade", "Base legal proposta (a validar)"], rows: [
          ["Conta e autenticação", "Permitir o acesso seguro e identificar o usuário.", "Execução de contrato (art. 7º, V) e cumprimento do dever de segurança."],
          ["Cadastro e gestão de pessoas pela igreja", "Organizar a comunidade e o cuidado das pessoas.", "A definir pela igreja controladora; dado sensível exige hipótese do art. 11."],
          ["Cuidado pastoral", "Acompanhar visitantes e membros.", "A definir pela igreja; dado sensível exige hipótese do art. 11."],
          ["Mensagens pelo WhatsApp", "Comunicar-se com quem tem autorização registrada.", "Consentimento do titular, registrado por finalidade (acolhimento, eventos, comunicados). Na importação por planilha, o registro vem da declaração do gestor, explicada na seção WhatsApp."],
          ["Registros de auditoria e segurança", "Proteger a plataforma e comprovar ações.", "Legítimo interesse (não sensível) e exercício regular de direitos."],
          ["Aceites e ciência de documentos", "Comprovar quando e qual versão foi aceita.", "Execução de contrato e exercício regular de direitos."],
        ] },
        { type: "p", text: "A ciência desta Política não é um consentimento para todos os tratamentos. Quando uma finalidade depende de consentimento, ele é registrado por finalidade e pode ser revogado. Na importação por planilha, o sistema não pede o consentimento diretamente à pessoa (ver a seção WhatsApp)." },
        { type: "pending", text: "Validade, como consentimento, da autorização declarada pela igreja na importação, e o que a igreja deve comprovar: a validar pelo jurídico antes da publicação." },
      ],
    },
    {
      id: "criancas",
      title: "5. Crianças e adolescentes",
      blocks: [
        { type: "p", text: "A plataforma não oferece contas de usuário a menores de 18 anos. Igrejas podem registrar crianças e adolescentes da comunidade (por exemplo, ministério infantil). Nesses casos, o tratamento deve atender ao melhor interesse do menor (LGPD, art. 14) e, em regra, exige consentimento específico de ao menos um dos pais ou responsável legal, sob responsabilidade da igreja controladora." },
        { type: "pending", text: "Orientações e controles específicos para dados de menores: a definir com o jurídico." },
      ],
    },
    {
      id: "papeis",
      title: "6. Responsabilidades da igreja e do Salmo23",
      blocks: [
        { type: "ul", items: [
          "A igreja define quem acessa, que dados cadastra, quais finalidades usa e como atende os titulares de seus registros.",
          "O Salmo23 aplica os controles técnicos, trata os dados conforme as instruções da igreja, ajuda no atendimento aos titulares e comunica incidentes à organização.",
          "As regras detalhadas constam do contrato de prestação de serviços e do anexo de tratamento de dados.",
        ] },
      ],
    },
    {
      id: "compartilhamento",
      title: "7. Com quem compartilhamos",
      blocks: [
        { type: "p", text: "Compartilhamos dados apenas com fornecedores necessários à prestação do serviço:" },
        { type: "table", head: ["Fornecedor / serviço", "Para quê", "Situação"], rows: [
          ["Supabase (banco de dados e autenticação)", "Armazenar os dados e autenticar usuários.", "Ativo."],
          ["Infraestrutura de hospedagem", "Executar a aplicação e os serviços de apoio.", "Ativo. Provedor e localização a confirmar."],
          ["Meta (WhatsApp Cloud API)", "Enviar e receber mensagens oficiais do WhatsApp.", "Disponível mediante habilitação por organização; envio real só quando habilitado."],
          ["Google / Firebase (login com Google)", "Autenticação por conta Google.", "Ainda não habilitado."],
          ["Provedor de inteligência artificial (Google Gemini)", "Sugestões de texto com revisão humana.", "Ainda não habilitado em ambiente real."],
          ["Evolution API (integração não oficial do WhatsApp)", "Alternativa ao WhatsApp oficial.", "Opcional; só após aceite dos riscos pela organização."],
        ] },
        { type: "p", text: "Não vendemos dados pessoais. Podemos divulgar dados quando a lei ou uma ordem de autoridade exigir." },
      ],
    },
    {
      id: "whatsapp",
      title: "8. WhatsApp",
      blocks: [
        { type: "p", text: "Mensagens só são enviadas a quem tem autorização registrada para a finalidade correspondente, e a autorização pode ser revogada. Pelo WhatsApp oficial, a Meta também trata os dados da conversa, conforme sua própria política. Integrações não oficiais, se vierem a ser oferecidas, terão termo específico e riscos informados." },
        { type: "p", text: "Na importação por planilha, a autorização é registrada a partir da declaração do gestor, e não de um pedido feito pelo sistema à pessoa:" },
        { type: "ul", items: [
          "A opção \"Estas pessoas autorizam receber mensagens da igreja pelo WhatsApp\" já vem marcada. O gestor pode desmarcá-la para toda a importação ou retirar pessoas uma a uma antes de confirmar.",
          "Com a opção marcada, cada pessoa importada com telefone, e que não foi retirada nem recusou na planilha, fica autorizada para acolhimento, eventos e comunicados.",
          "Se a planilha tem uma coluna sobre essa autorização, a recusa é respeitada e uma resposta que o sistema não reconhece conta como recusa. Resposta em branco segue a opção geral.",
          "Depois, o gestor pode revogar cada finalidade no perfil da pessoa. Com o número da igreja conectado ao WhatsApp oficial, quem responder PARAR ou SAIR também deixa de receber.",
          "Um número que já pediu para não receber continua bloqueado no envio, mesmo que a planilha o marque como autorizado.",
        ] },
      ],
    },
    {
      id: "ia",
      title: "9. Inteligência artificial",
      blocks: [
        { type: "p", text: "Recursos de IA, quando habilitados, apenas sugerem conteúdo e são sempre revisados por uma pessoa. O envio de dados de pessoas a provedores de IA depende de habilitação expressa e de base adequada." },
        { type: "pending", text: "Confirmação, com o fornecedor escolhido, de que os dados não são usados para treinamento e de onde são processados." },
      ],
    },
    {
      id: "internacional",
      title: "10. Transferências internacionais",
      blocks: [
        { type: "p", text: "Alguns fornecedores podem tratar dados fora do Brasil. Nesse caso, a transferência observa o art. 33 da LGPD." },
        { type: "pending", text: "Países de tratamento de cada fornecedor e mecanismo de transferência adotado: a confirmar antes da publicação." },
      ],
    },
    {
      id: "retencao",
      title: "11. Retenção e eliminação",
      blocks: [
        { type: "p", text: "Mantemos os dados pelo tempo necessário à finalidade, ao contrato e às obrigações legais, e depois os eliminamos ou anonimizamos. Registros de aceite e de auditoria podem ser mantidos como prova do exercício regular de direitos." },
        { type: "pending", text: "Prazos de retenção por categoria (conta, pessoas cadastradas, mensagens, auditoria, backups): a aprovar. Não há prazos publicados nesta minuta." },
      ],
    },
    {
      id: "seguranca",
      title: "12. Segurança da informação",
      blocks: [
        { type: "p", text: "Medidas existentes hoje:" },
        { type: "ul", items: [
          "isolamento dos dados por organização no banco de dados (políticas de segurança por linha);",
          "controle de acesso por papel, verificado no servidor;",
          "credenciais de integrações armazenadas cifradas;",
          "registros de auditoria de ações selecionadas.",
        ] },
        { type: "pending", text: "Política de backup (frequência, local, criptografia e retenção): a confirmar com a operação antes de ser descrita aqui." },
        { type: "p", text: "Nenhum sistema é totalmente imune a falhas. Não declaramos certificações que não possuímos." },
      ],
    },
    {
      id: "direitos",
      title: "13. Seus direitos",
      blocks: [
        { type: "p", text: "Você pode solicitar: confirmação de que tratamos seus dados; acesso; correção; anonimização, bloqueio ou eliminação de dados desnecessários ou tratados em desconformidade; portabilidade, quando aplicável; eliminação de dados tratados com seu consentimento; informação sobre compartilhamentos; informação sobre a possibilidade de não consentir e suas consequências; revogação do consentimento; e revisão de decisões automatizadas." },
        { type: "p", text: "Como o pedido é tratado depende do que você quer atingir: encerrar sua conta, sair de uma igreja ou excluir registros mantidos pela igreja são situações diferentes. Veja a página Exclusão de dados e direitos do titular." },
      ],
    },
    {
      id: "canal",
      title: "14. Canal de atendimento",
      blocks: [
        { type: "p", text: "Usuários autenticados podem abrir pedidos pela própria conta. A conta é a forma de comprovar a identidade." },
        { type: "pending", text: "Canal público de atendimento ao titular (e-mail ou formulário) e contato do encarregado: a ser definido pela empresa antes da publicação." },
      ],
    },
    {
      id: "alteracoes",
      title: "15. Alterações desta Política",
      blocks: [
        { type: "p", text: "Podemos atualizar esta Política. Mudanças relevantes serão informadas e pedirão nova ciência. As versões anteriores permanecem disponíveis para consulta." },
      ],
    },
  ],
};
