/** Friendly reading of `person_contact_readiness`: the reasons come from the single eligibility rule in the database. */
export const PURPOSES = ["acolhimento", "eventos", "comunicados"] as const;
export type Purpose = typeof PURPOSES[number];
export type Readiness = { hasPhone: boolean; phoneValid: boolean; reasons: Record<Purpose, string | null> };

export const PURPOSE_LABEL: Record<Purpose, string> = { acolhimento: "Acolhimento", eventos: "Eventos", comunicados: "Comunicados" };

export function parseReadiness(value: unknown): Readiness | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as { hasPhone?: unknown; phoneValid?: unknown; reasons?: unknown };
  if (typeof raw.hasPhone !== "boolean" || typeof raw.phoneValid !== "boolean" || !raw.reasons || typeof raw.reasons !== "object") return null;
  const reasons = {} as Record<Purpose, string | null>;
  for (const purpose of PURPOSES) {
    const reason = (raw.reasons as Record<string, unknown>)[purpose];
    if (reason !== null && reason !== undefined && typeof reason !== "string") return null;
    reasons[purpose] = reason ?? null;
  }
  return { hasPhone: raw.hasPhone, phoneValid: raw.phoneValid, reasons };
}

export function reasonLabel(reason: string, readiness: Pick<Readiness, "hasPhone">): string {
  switch (reason) {
    case "telefone_invalido": return readiness.hasPhone ? "Telefone fora do padrão. Corrija com DDD, por exemplo (11) 99999-9999." : "Sem telefone cadastrado. Informe o telefone no cadastro.";
    case "sem_consentimento": return "Sem consentimento para esta finalidade.";
    case "descadastrado": return "A pessoa pediu para não receber mensagens (descadastro).";
    case "arquivado": return "Cadastro arquivado.";
    case "nao_encontrado": return "Cadastro não encontrado nesta organização.";
    default: return "Não elegível para esta finalidade.";
  }
}

export function summarizeReadiness(readiness: Readiness): { ready: Purpose[]; blocked: { purpose: Purpose; message: string }[] } {
  const ready: Purpose[] = [];
  const blocked: { purpose: Purpose; message: string }[] = [];
  for (const purpose of PURPOSES) {
    const reason = readiness.reasons[purpose];
    if (reason === null) ready.push(purpose); else blocked.push({ purpose, message: reasonLabel(reason, readiness) });
  }
  return { ready, blocked };
}
