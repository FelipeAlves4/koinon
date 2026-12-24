/**
 * Identidade comercial centralizada. "Koinon" continua sendo o nome técnico
 * interno (pacotes, chaves, variáveis); o nome exibido ao usuário é Salmo23.
 * Wordmark provisório: trocar por arquivos oficiais alterando só este arquivo e `components/brand.tsx`.
 */
export const BRAND = {
  name: "Salmo23",
  tagline: "Tecnologia que conecta vidas",
  description: "Uma plataforma para conectar pessoas, organizar sua comunidade e transformar gestão em cuidado.",
  // Canal comercial: a venda é assistida (conversa, reunião e contrato), sem checkout.
  contactUrl: "https://wa.me/5514998598589?text=" + encodeURIComponent("Olá! Quero conhecer o Salmo23 para a minha igreja."),
  modules: { care: "Cuidado Pastoral", connect: "Salmo23 Conexão", flow: "Salmo23 Fluxo" },
} as const;
