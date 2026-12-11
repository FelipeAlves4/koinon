import type { LegalVersion } from "../types";

/** Só lista o que o código realmente grava hoje. Não há análise de desempenho nem marketing. */
export const COOKIES_0_1_0: LegalVersion = {
  document: "cookies",
  version: "0.1.0",
  status: "draft",
  effectiveDate: null,
  material: true,
  summary: "Minuta inicial para revisão jurídica. Não está em vigor.",
  sections: [
    {
      id: "o-que-sao",
      title: "1. O que são cookies e armazenamento local",
      blocks: [
        { type: "p", text: "Cookies são pequenos arquivos gravados no seu navegador. O armazenamento local (localStorage) cumpre função parecida. Tratamos os dois da mesma forma nesta Política." },
      ],
    },
    {
      id: "como-usamos",
      title: "2. Como usamos",
      blocks: [
        { type: "p", text: "Hoje o Salmo23 usa apenas itens estritamente necessários e um item opcional de preferência de exibição. Não usamos cookies de análise de desempenho nem de marketing, e não instalamos rastreadores de terceiros. Se isso mudar, esta Política será atualizada e pediremos sua autorização antes de instalar qualquer item opcional." },
      ],
    },
    {
      id: "tabela",
      title: "3. Itens utilizados",
      blocks: [
        { type: "table", head: ["Item", "Categoria", "Finalidade", "Duração"], rows: [
          ["sb-…-auth-token (cookie)", "Estritamente necessário", "Mantém sua sessão autenticada.", "Enquanto a sessão estiver ativa, conforme as regras do provedor de autenticação."],
          ["koinon-fb / __Host-koinon-fb (cookie)", "Estritamente necessário", "Sessão do login com conta Google, quando esse login estiver habilitado. Hoje não habilitado.", "Curta, renovada pelo servidor."],
          ["koinon-fb-signed-out (cookie)", "Estritamente necessário", "Lembra que você saiu, para não retomar a sessão sozinha.", "14 dias."],
          ["s23_consent (cookie)", "Estritamente necessário", "Guarda suas escolhas de cookies e a versão desta Política.", "6 meses."],
          ["koinon:demo:v1 (localStorage)", "Estritamente necessário", "Dados fictícios da demonstração, que você pediu para explorar. Só existe no modo demonstração.", "Até você limpar o navegador."],
          ["koinon:workspace:sidebar-collapsed:v1 (localStorage)", "Preferências opcionais", "Lembra se você recolheu o menu lateral.", "Até você limpar o navegador ou revogar."],
        ] },
        { type: "pending", text: "Duração do cookie de consentimento (6 meses): proposta técnica, a validar pelo jurídico." },
      ],
    },
    {
      id: "escolhas",
      title: "4. Suas escolhas",
      blocks: [
        { type: "ul", items: [
          "Na primeira visita, você pode aceitar todos, recusar os opcionais ou personalizar.",
          "Os itens opcionais começam desativados e só são gravados depois da sua autorização.",
          "Recusar os opcionais não impede o acesso à plataforma.",
          "Você pode rever, recusar ou revogar a qualquer momento pelo link Preferências de cookies no rodapé.",
          "Ao revogar, apagamos os itens opcionais já gravados neste navegador.",
        ] },
      ],
    },
    {
      id: "registro",
      title: "5. Registro das suas escolhas",
      blocks: [
        { type: "p", text: "Suas escolhas ficam apenas no seu navegador, no cookie s23_consent, com a versão desta Política. Não enviamos esse registro ao servidor nem o associamos à sua conta." },
      ],
    },
  ],
};
