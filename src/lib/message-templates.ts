export const templatePurposes = ["boas-vindas", "lembrete-de-culto", "acompanhamento-de-visitante", "convite-para-evento", "aniversario"] as const;
export type TemplatePurpose = (typeof templatePurposes)[number];

export const allowedTemplateVariables = ["primeiro_nome", "nome_completo", "nome", "igreja", "congregacao", "data", "hora", "evento"] as const;
export type TemplateVariable = (typeof allowedTemplateVariables)[number];

export const starterTemplates: ReadonlyArray<{ name: string; purpose: TemplatePurpose; body: string }> = [
  { name: "Boas-vindas", purpose: "boas-vindas", body: "Olá, {nome}! Foi uma alegria receber você na {igreja}. Estamos à disposição para caminhar com você." },
  { name: "Lembrete de culto", purpose: "lembrete-de-culto", body: "Olá, {nome}! Lembramos que teremos culto em {data}. Esperamos você na {igreja}." },
  { name: "Acompanhamento de visitante", purpose: "acompanhamento-de-visitante", body: "Olá, {nome}! Como foi sua experiência na {igreja}? Se quiser conversar, nossa equipe está por aqui." },
  { name: "Convite para evento", purpose: "convite-para-evento", body: "Olá, {nome}! Você está convidado para {evento}, em {data}. Será uma alegria ter você com a {igreja}." },
  { name: "Aniversário", purpose: "aniversario", body: "Feliz aniversário, {nome}! Que este novo ciclo seja cheio de graça e esperança. Com carinho, {igreja}." },
];

const variablePattern = /\{([^{}]+)\}/g;

export function hasOnlyAllowedVariables(value: string) {
  const matches = [...value.matchAll(variablePattern)];
  if (matches.some((match) => !allowedTemplateVariables.includes(match[1] as TemplateVariable))) return false;
  return !value.replace(variablePattern, "").match(/[{}]/);
}

export function renderTemplatePreview(value: string, variables: Partial<Record<TemplateVariable, string>>) {
  return value.replace(variablePattern, (match, key: string) => variables[key as TemplateVariable] ?? match);
}

export function purposeLabel(purpose: TemplatePurpose) {
  return {
    "boas-vindas": "Boas-vindas",
    "lembrete-de-culto": "Lembrete de culto",
    "acompanhamento-de-visitante": "Acompanhamento de visitante",
    "convite-para-evento": "Convite para evento",
    aniversario: "Aniversário",
  }[purpose];
}
