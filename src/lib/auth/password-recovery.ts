/** Regras puras da recuperação de senha (Supabase Auth). Sem acesso a rede: testáveis isoladamente. */

export const RECOVERY_PATH = "/redefinir-senha";
export const RECOVERY_NEW_PASSWORD_MIN = 10;

export function validRecoveryEmail(email: unknown): email is string {
  return typeof email === "string" && email.length <= 254 && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email.trim());
}

/**
 * Destino do link do e-mail. Vem SEMPRE de KOINON_APP_ORIGIN (nunca do Host/Origin da requisição, que o atacante controla)
 * e o caminho é fixo: não existe `next` na recuperação. Sem origem válida devolve undefined e o Supabase usa o Site URL.
 */
export function recoveryRedirectUrl(origin: string | undefined): string | undefined {
  if (!origin) return undefined;
  try {
    const url = new URL(origin);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.protocol !== "https:" && !(local && url.protocol === "http:")) return undefined;
    return `${url.origin}${RECOVERY_PATH}`;
  } catch { return undefined; }
}

export function validateNewPassword(password: unknown, confirm: unknown): "ok" | "password_short" | "password_long" | "mismatch" {
  if (typeof password !== "string" || password.length < RECOVERY_NEW_PASSWORD_MIN) return "password_short";
  if (new TextEncoder().encode(password).length > 72) return "password_long";
  if (password !== confirm) return "mismatch";
  return "ok";
}

/** token_hash do e-mail: opaco, só caracteres seguros e tamanho limitado. */
export function parseTokenHash(value: unknown): string | null {
  return typeof value === "string" && /^[A-Za-z0-9_-]{8,128}$/.test(value) ? value : null;
}

/** code do fluxo PKCE (link padrão do Supabase). */
export function parseAuthCode(value: unknown): string | null {
  return typeof value === "string" && /^[A-Za-z0-9._-]{8,256}$/.test(value) ? value : null;
}
