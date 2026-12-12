/**
 * Preferências de cookies. Só existem as categorias que o código usa de fato.
 * `necessary` está sempre ativa; `preferences` só grava depois da autorização.
 * Análise de desempenho e marketing não existem hoje: não há categoria, script nem controle fictício para elas.
 */
export const CONSENT_COOKIE = "s23_consent";
export const CONSENT_MAX_AGE = 180 * 24 * 60 * 60;
export const CONSENT_EVENT = "koinon-consent-change";
export const OPEN_PREFERENCES_EVENT = "koinon-open-cookie-preferences";

export type ConsentCategory = "necessary" | "preferences";
export const OPTIONAL_CATEGORIES = [
  { id: "preferences", title: "Preferências opcionais", body: "Lembram escolhas de exibição, como o menu lateral recolhido. Sem elas, tudo funciona; você só precisa refazer a escolha." },
] as const satisfies readonly { id: Exclude<ConsentCategory, "necessary">; title: string; body: string }[];

export type ConsentState = { version: string; preferences: boolean; decidedAt: string };

/** Versão da política de cookies em que a escolha foi feita. Muda de MAJOR.MINOR → pergunta de novo. */
function series(version: string) { return version.split(".").slice(0, 2).join("."); }

export function serializeConsent(state: ConsentState): string {
  return encodeURIComponent(JSON.stringify({ v: state.version, p: state.preferences ? 1 : 0, t: state.decidedAt }));
}

export function parseConsent(raw: string | null | undefined): ConsentState | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(decodeURIComponent(raw)) as { v?: unknown; p?: unknown; t?: unknown };
    if (typeof value.v !== "string" || typeof value.t !== "string" || (value.p !== 0 && value.p !== 1)) return null;
    return { version: value.v, preferences: value.p === 1, decidedAt: value.t };
  } catch { return null; }
}

/** Escolha válida para a política atual; se a política mudou materialmente, a escolha antiga não vale. */
export function validConsent(state: ConsentState | null, currentPolicyVersion: string): ConsentState | null {
  return state && series(state.version) === series(currentPolicyVersion) ? state : null;
}

export function allowed(state: ConsentState | null, category: ConsentCategory): boolean {
  return category === "necessary" || Boolean(state?.[category]);
}

export function decide(preferences: boolean, policyVersion: string, now = new Date()): ConsentState {
  return { version: policyVersion, preferences, decidedAt: now.toISOString() };
}
