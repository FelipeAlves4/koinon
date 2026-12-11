import type { LegalVersion } from "../types";

export const DATA_DELETION_0_1_0: LegalVersion = {
  document: "data_deletion",
  version: "0.1.0",
  status: "draft",
  effectiveDate: null,
  material: true,
  summary: "Minuta inicial para revisão jurídica. Não está em vigor.",
  sections: [
    {
      id: "visao-geral",
      title: "1. Seus direitos como titular",
      blocks: [
        { type: "p", text: "A Lei Geral de Proteção de Dados (art. 18) garante direitos sobre seus dados pessoais: confirmação do tratamento, acesso, correção, anonimização, bloqueio ou eliminação, portabilidade, informação sobre compartilhamento, revogação de consentimento e revisão de decisões automatizadas." },
      ],
    },
    {
      id: "tres-situacoes",
      title: "2. Três situações diferentes",
      blocks: [
        { type: "p", text: "O que acontece depende de qual destes pedidos você faz:" },
        { type: "table", head: ["Pedido", "O que significa", "Quem decide e executa"], rows: [
          ["Excluir minha conta", "Encerrar seu acesso e eliminar ou anonimizar os dados da conta que o Salmo23 mantém como controlador.", "Salmo23, após verificar sua identidade."],
          ["Desvincular-me de uma igreja", "Deixar de ter acesso aos dados daquela igreja. Não apaga, por si só, os registros que ela mantém.", "A igreja e o Salmo23, conforme o vínculo."],
          ["Excluir registros que a igreja mantém sobre mim", "Pedir à igreja controladora a eliminação, anonimização ou bloqueio dos registros cadastrados por ela (por exemplo, como membro ou visitante).", "A igreja controladora; o Salmo23 apoia e executa as instruções dela."],
        ] },
      ],
    },
    {
      id: "como-pedir",
      title: "3. Como fazer o pedido",
      blocks: [
        { type: "p", text: "Se você tem conta, entre e abra o pedido em Meus dados e privacidade. A sessão autenticada é a forma de comprovar sua identidade; você acompanha o andamento no mesmo lugar." },
        { type: "pending", text: "Canal público para quem não tem conta (e-mail ou formulário do encarregado): a ser definido pela empresa antes da publicação. Enquanto não existir, esta página não oferece um canal público e deve ser publicada somente depois dessa definição." },
      ],
    },
    {
      id: "identidade",
      title: "4. Verificação de identidade",
      blocks: [
        { type: "p", text: "Para proteger você, confirmamos a identidade de quem pede de forma proporcional ao risco. Pedidos feitos pela conta autenticada já têm a identidade verificada. Podemos pedir informações adicionais quando houver dúvida, sempre as mínimas necessárias." },
      ],
    },
    {
      id: "nao-automatica",
      title: "5. Nada é apagado automaticamente",
      blocks: [
        { type: "ul", items: [
          "Cada pedido é analisado antes de qualquer eliminação irreversível.",
          "Podemos manter dados quando a lei exigir ou para o exercício regular de direitos (por exemplo, o registro de que um documento foi aceito). Informaremos o que foi mantido e por quê.",
          "Quando eliminar prejudicar outras pessoas ou registros que a igreja deva manter, podemos optar por anonimizar ou bloquear.",
        ] },
        { type: "pending", text: "Prazo de resposta e prazos de retenção após a eliminação: a definir pelo jurídico, respeitando os prazos legais." },
      ],
    },
    {
      id: "consentimento",
      title: "6. Revogar consentimentos",
      blocks: [
        { type: "p", text: "Você pode revogar o consentimento para receber mensagens a qualquer momento, pedindo à igreja que o registrou ou pelo pedido de revogação. Cookies opcionais podem ser revogados pelo link Preferências de cookies, no rodapé." },
      ],
    },
  ],
};
