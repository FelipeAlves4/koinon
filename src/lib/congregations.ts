/** Mapeia o erro do banco para um estado de tela. Nada do texto do banco chega ao usuário. */
export function congregationOutcome(message: string | undefined): "duplicate" | "denied" | "error" {
  const m = message ?? "";
  if (/duplicate congregation/i.test(m)) return "duplicate";
  if (/congregation denied|not found/i.test(m)) return "denied";
  return "error";
}

export const CONGREGATION_MESSAGES: Record<string, { tone: "status" | "alert"; text: string }> = {
  created: { tone: "status", text: "Congregação cadastrada." },
  updated: { tone: "status", text: "Congregação atualizada." },
  activated: { tone: "status", text: "Congregação reativada." },
  deactivated: { tone: "status", text: "Congregação desativada. As pessoas e o histórico vinculados a ela foram mantidos." },
  duplicate: { tone: "alert", text: "Já existe uma congregação com este nome na sua igreja." },
  denied: { tone: "alert", text: "Você não tem permissão para alterar esta congregação." },
  invalid: { tone: "alert", text: "Dados inválidos. Informe o nome (até 160 caracteres) e, se quiser, cidade e a sigla do estado com 2 letras." },
  error: { tone: "alert", text: "Não foi possível concluir a ação. Tente novamente." },
};

/** Estado de tela (?status=) quando aprovar um novo cadastro exige uma congregação. */
export const NEEDS_CONGREGATION = "congregation_required";
export const NEEDS_CONGREGATION_MESSAGE = "Para aprovar e criar um novo cadastro de membro é preciso escolher uma congregação ativa da sua igreja.";
