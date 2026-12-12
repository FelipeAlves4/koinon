/** Browser side of the Firebase session. Tokens are never stored by Koinon code. */
export type TokenSource = { getIdToken(forceRefresh?: boolean): Promise<string> };

export type ExchangeResult = { ok: true } | { ok: false; error: string };

async function post(idToken: string, send: typeof fetch, renew: boolean) {
  const response = await send("/api/auth/firebase/session", {
    method: "POST", cache: "no-store", credentials: "same-origin",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken, renew }),
  });
  const body = await response.json().catch(() => ({})) as { status?: string; error?: string };
  return { ok: response.ok, ...body };
}

export async function exchangeSession(user: TokenSource, send: typeof fetch = fetch, renew = false): Promise<ExchangeResult> {
  try {
    let result = await post(await user.getIdToken(), send, renew);
    // First access: the backend has just set the role claim.
    if (result.ok && result.status === "refresh_required") result = await post(await user.getIdToken(true), send, renew);
    if (result.ok && result.status === "active") return { ok: true };
    return { ok: false, error: result.error ?? "dependency_unavailable" };
  } catch {
    return { ok: false, error: "dependency_unavailable" };
  }
}

/** Errors after which the local Firebase session cannot be reused. */
export const TERMINAL_SESSION_ERRORS = new Set(["unauthenticated", "reauthentication_required", "session_revoked", "identity_inactive", "session_replaced", "session_ended"]);

const MESSAGES: Record<string, string> = {
  unauthenticated: "Sua sessão expirou. Entre novamente.",
  reauthentication_required: "Por segurança, entre novamente para continuar.",
  session_revoked: "Esta sessão foi encerrada. Entre novamente.",
  identity_inactive: "Este acesso está desativado. Fale com o responsável pela sua organização.",
  session_ended: "Você saiu desta conta. Entre novamente.",
  session_replaced: "Outra forma de acesso está em uso neste navegador.",
  email_not_verified: "Confirme seu e-mail antes de continuar.",
  rate_limited: "Muitas tentativas. Aguarde alguns minutos.",
  identity_conflict: "Esta forma de acesso já pertence a outra conta. Não unimos contas automaticamente.",
  invalid_challenge: "A confirmação expirou. Comece o vínculo novamente.",
  not_linked: "Não há outra forma de acesso vinculada a esta conta.",
};

export function sessionErrorMessage(error: string) {
  return MESSAGES[error] ?? "O acesso está indisponível no momento. Tente novamente.";
}

export function safeNextPath(value: unknown) {
  return typeof value === "string" && /^\/(area|platform|comunidade)(\/[A-Za-z0-9/_-]*)?$|^\/convite\/[A-Za-z0-9_-]{22,43}$/.test(value) ? value : "/area";
}
