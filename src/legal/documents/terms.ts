import type { LegalVersion } from "../types";

/** Minuta dos Termos de Uso. Pendências jurídicas ficam como blocos `pending`; nada é inventado. */
export const TERMS_0_1_0: LegalVersion = {
  document: "terms",
  version: "0.1.0",
  status: "draft",
  effectiveDate: null,
  material: true,
  summary: "Minuta inicial para revisão jurídica. Não está em vigor.",
  sections: [
    {
      id: "quem-somos",
      title: "1. Sobre estes Termos",
      blocks: [
        { type: "p", text: "Estes Termos de Uso regulam o acesso e o uso do Salmo23, plataforma de gestão e cuidado de comunidades religiosas, e se aplicam a quem cria uma conta ou usa a plataforma em nome de uma igreja ou organização." },
        { type: "pending", text: "Identificação da empresa responsável (razão social, CNPJ, endereço e canal de contato jurídico): a ser informada pela empresa antes da publicação." },
        { type: "p", text: "O tratamento de dados pessoais é descrito na Política de Privacidade. Os Termos e a Política são documentos distintos: aceitar os Termos não equivale a consentir com todos os tratamentos de dados descritos na Política." },
      ],
    },
    {
      id: "elegibilidade",
      title: "2. Elegibilidade e criação de conta",
      blocks: [
        { type: "ul", items: [
          "A conta é pessoal e destinada a maiores de 18 anos com capacidade civil para contratar ou atuar em nome da organização.",
          "O acesso ocorre por convite ou vínculo autorizado por uma organização ou pela administração da plataforma. Não há cadastro aberto de contas de gestão.",
          "Você deve fornecer informações verdadeiras e mantê-las atualizadas.",
        ] },
        { type: "pending", text: "Regras de elegibilidade para menores de 18 anos como usuários da plataforma, se existirem, dependem de definição e revisão jurídica." },
      ],
    },
    {
      id: "uso-autorizado",
      title: "3. Uso autorizado",
      blocks: [
        { type: "p", text: "Você pode usar o Salmo23 para as finalidades da sua organização, de acordo com o seu papel de acesso. É proibido:" },
        { type: "ul", items: [
          "acessar dados de outra organização ou tentar contornar controles de acesso;",
          "usar a plataforma para enviar mensagens sem base adequada, spam ou conteúdo ilícito;",
          "inserir dados de terceiros sem ter autorização ou base para tratá-los;",
          "tentar comprometer a segurança, a disponibilidade ou a integridade do serviço;",
          "copiar, revender ou sublicenciar o serviço sem autorização.",
        ] },
      ],
    },
    {
      id: "convites-vinculos",
      title: "4. Convites e vínculos com organizações",
      blocks: [
        { type: "p", text: "Um convite vincula sua conta a uma organização com um papel de acesso. A organização pode alterar ou encerrar esse vínculo. Ao deixar uma organização, você perde o acesso aos dados dela; isso não exclui, por si só, os registros que a organização mantém conforme a Política de Privacidade." },
      ],
    },
    {
      id: "responsabilidades",
      title: "5. Responsabilidades de usuários e gestores",
      blocks: [
        { type: "ul", items: [
          "Cada usuário responde pelas ações feitas com sua conta e pelo uso adequado das informações a que tem acesso.",
          "Gestores e administradores da organização decidem quem acessa quais dados, cadastram pessoas, definem finalidades e conduzem as comunicações. Eles devem ter base adequada para cada tratamento, em especial para dados sensíveis, como a condição de membro de uma religião, e respeitar as escolhas dos titulares.",
          "O Salmo23 fornece a plataforma e os controles técnicos descritos na Política de Privacidade. A divisão de responsabilidades entre a organização e o Salmo23 está descrita naquela Política e no contrato de prestação de serviços.",
        ] },
      ],
    },
    {
      id: "planos",
      title: "6. Planos, contratação e pagamento",
      blocks: [
        { type: "p", text: "A contratação de planos é feita manualmente, com a equipe do Salmo23, mediante proposta ou contrato. Esta versão da plataforma não possui checkout automático." },
        { type: "p", text: "O pagamento por Pix, quando oferecido, segue as condições comerciais acordadas para o plano contratado." },
        { type: "pending", text: "Valores, periodicidade, prazos de pagamento, reajuste, multa e política de reembolso: dependem das condições comerciais e da revisão jurídica." },
      ],
    },
    {
      id: "cancelamento",
      title: "7. Cancelamento e suspensão",
      blocks: [
        { type: "ul", items: [
          "A organização contratante pode solicitar o cancelamento conforme o contrato.",
          "O acesso pode ser suspenso em caso de violação destes Termos, risco à segurança ou ordem legal, com aviso prévio sempre que possível.",
          "Ao término, a exportação e a eliminação dos dados seguem o contrato e a Política de Privacidade, respeitadas as retenções exigidas por lei.",
        ] },
        { type: "pending", text: "Prazos de aviso, de exportação e de eliminação após o término: a definir com o jurídico." },
      ],
    },
    {
      id: "propriedade-intelectual",
      title: "8. Propriedade intelectual",
      blocks: [
        { type: "p", text: "O software, a marca e o design do Salmo23 pertencem à empresa responsável ou a seus licenciantes. Os dados e conteúdos inseridos pela organização continuam sendo da organização e dos respectivos titulares; o Salmo23 os trata apenas para prestar o serviço." },
      ],
    },
    {
      id: "integracoes",
      title: "9. Integrações externas",
      blocks: [
        { type: "p", text: "Integrações com serviços de terceiros (por exemplo, WhatsApp) estão sujeitas aos termos do respectivo fornecedor e só funcionam quando habilitadas para a organização." },
        { type: "ul", items: [
          "WhatsApp oficial (API da Meta): integração suportada, usada conforme as políticas da Meta, sujeita a habilitação e aprovação de modelos de mensagem.",
          "Integração alternativa não oficial (Evolution API): opcional e sem cobrança por mensagem. Depende de aceite específico, versionado, por um gestor da organização. O número pode ser desconectado, limitado ou banido pelo WhatsApp e o serviço pode falhar; a organização assume a escolha do provedor, o número utilizado e o conteúdo enviado.",
        ] },
      ],
    },
    {
      id: "ia",
      title: "10. Inteligência artificial e supervisão humana",
      blocks: [
        { type: "p", text: "Recursos de inteligência artificial, quando habilitados, geram sugestões que podem conter erros. Nenhuma sugestão substitui o julgamento da equipe: decisões sobre pessoas, atendimento pastoral e envio de mensagens são sempre da organização, com revisão humana. Os resultados não constituem aconselhamento jurídico, médico ou psicológico." },
      ],
    },
    {
      id: "seguranca-conta",
      title: "11. Segurança da conta",
      blocks: [
        { type: "ul", items: [
          "Mantenha suas credenciais em sigilo e não as compartilhe.",
          "Avise-nos se suspeitar de acesso indevido.",
          "Use apenas as formas de acesso oferecidas pela plataforma.",
        ] },
      ],
    },
    {
      id: "suporte",
      title: "12. Suporte",
      blocks: [
        { type: "pending", text: "Canais, horários e prazos de atendimento do suporte: a definir pela empresa e refletir no contrato." },
      ],
    },
    {
      id: "alteracoes",
      title: "13. Alterações destes Termos",
      blocks: [
        { type: "p", text: "Podemos atualizar estes Termos. Mudanças materiais exigirão novo aceite no seu próximo acesso. Mudanças meramente editoriais ou visuais não exigem novo aceite. As versões anteriores permanecem disponíveis para consulta." },
      ],
    },
    {
      id: "consumidor",
      title: "14. Direitos do consumidor e legislação aplicável",
      blocks: [
        { type: "p", text: "Nada nestes Termos limita direitos que a lei assegura ao contratante, inclusive os previstos no Código de Defesa do Consumidor quando aplicável, nem exclui responsabilidade que a lei não permita excluir." },
        { type: "p", text: "Aplica-se a legislação brasileira, incluindo a Lei Geral de Proteção de Dados (Lei 13.709/2018)." },
        { type: "pending", text: "Foro e eventual cláusula de resolução de disputas: a definir pelo jurídico, respeitada a legislação consumerista." },
      ],
    },
  ],
};
