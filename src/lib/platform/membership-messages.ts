/** Friendly outcome of `assign_organization_membership_by_email`; the database only returns a code. */
export const MEMBERSHIP_MESSAGES: Record<string, { ok: boolean; message: string }> = {
  ok: { ok: true, message: "Vínculo salvo." },
  invalid_email: { ok: false, message: "Informe um e-mail válido." },
  invalid_role: { ok: false, message: "Escolha uma função válida." },
  invalid_request: { ok: false, message: "Revise os campos do formulário." },
  organization_not_found: { ok: false, message: "A igreja escolhida não foi encontrada." },
  account_not_found: { ok: false, message: "Não existe conta com esse e-mail. A pessoa precisa ter criado o acesso ao Salmo23 antes." },
  account_not_activated: { ok: false, message: "Esta conta existe, mas ainda não acessou o Salmo23. Peça para a pessoa entrar uma vez e tente novamente." },
  administrator_target: { ok: false, message: "Esta conta é de administração global e não recebe vínculo com igreja." },
  self_assignment: { ok: false, message: "Você não pode alterar o próprio vínculo." },
};
export const MEMBERSHIP_FALLBACK = { ok: false, message: "Não foi possível salvar o vínculo agora. Tente novamente." } as const;

export function membershipOutcome(code: unknown): { ok: boolean; message: string } {
  return typeof code === "string" && Object.hasOwn(MEMBERSHIP_MESSAGES, code) ? MEMBERSHIP_MESSAGES[code] : MEMBERSHIP_FALLBACK;
}
