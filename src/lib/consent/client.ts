"use client";
import { CONSENT_COOKIE, CONSENT_EVENT, CONSENT_MAX_AGE, allowed, parseConsent, serializeConsent, validConsent, type ConsentCategory, type ConsentState } from "./consent";
// Importa só o documento de cookies (o registro inteiro traz node:crypto). Um teste garante que é a versão atual.
import { COOKIES_0_1_0 } from "@/legal/documents/cookies";

/** Versão da política de cookies em vigor para o navegador. */
export const COOKIE_POLICY_VERSION = COOKIES_0_1_0.version;

/** Itens opcionais que o código grava. Ao revogar, são apagados. */
const OPTIONAL_STORAGE_KEYS = ["koinon:workspace:sidebar-collapsed:v1", "salmo23:member-splash:v1"];

function readRaw(): string | null {
  if (typeof document === "undefined") return null;
  const entry = document.cookie.split("; ").find(item => item.startsWith(`${CONSENT_COOKIE}=`));
  return entry ? entry.slice(CONSENT_COOKIE.length + 1) : null;
}

export function readConsent(): ConsentState | null {
  return validConsent(parseConsent(readRaw()), COOKIE_POLICY_VERSION);
}

/** Snapshot estável para useSyncExternalStore: a string do cookie, não um objeto novo a cada leitura. */
export function readConsentSnapshot(): string { return readRaw() ?? ""; }

export function consentFromSnapshot(snapshot: string): ConsentState | null {
  return validConsent(parseConsent(snapshot || null), COOKIE_POLICY_VERSION);
}

export function subscribeConsent(callback: () => void) {
  window.addEventListener(CONSENT_EVENT, callback);
  return () => window.removeEventListener(CONSENT_EVENT, callback);
}

export function saveConsent(state: ConsentState) {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${CONSENT_COOKIE}=${serializeConsent(state)}; Path=/; Max-Age=${CONSENT_MAX_AGE}; SameSite=Lax${secure}`;
  // Revogar apaga o que já foi gravado com a autorização anterior.
  if (!state.preferences) for (const key of OPTIONAL_STORAGE_KEYS) {
    try { window.localStorage.removeItem(key); window.sessionStorage.removeItem(key); } catch { /* armazenamento indisponível */ }
  }
  window.dispatchEvent(new Event(CONSENT_EVENT));
}

export function consentAllows(category: ConsentCategory): boolean { return allowed(readConsent(), category); }
