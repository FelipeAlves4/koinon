import { contentHash } from "./hash";
import { COOKIES_0_1_0 } from "./documents/cookies";
import { DATA_DELETION_0_1_0 } from "./documents/data-deletion";
import { PRIVACY_0_1_0 } from "./documents/privacy";
import { TERMS_0_1_0 } from "./documents/terms";
import type { LegalDocument, LegalSlug, LegalVersion } from "./types";

export const LEGAL_DOCUMENTS: Record<LegalSlug, LegalDocument> = {
  terms: { slug: "terms", route: "/termos-de-uso", title: "Termos de Uso", short: "Termos de Uso", acceptanceKind: "terms_acceptance", versions: [TERMS_0_1_0] },
  privacy: { slug: "privacy", route: "/privacidade", title: "Política de Privacidade", short: "Privacidade", acceptanceKind: "privacy_acknowledgement", versions: [PRIVACY_0_1_0] },
  cookies: { slug: "cookies", route: "/cookies", title: "Política de Cookies", short: "Cookies", acceptanceKind: null, versions: [COOKIES_0_1_0] },
  data_deletion: { slug: "data_deletion", route: "/exclusao-de-dados", title: "Exclusão de dados e direitos do titular", short: "Exclusão de dados", acceptanceKind: null, versions: [DATA_DELETION_0_1_0] },
};

export const LEGAL_LIST: LegalDocument[] = [LEGAL_DOCUMENTS.privacy, LEGAL_DOCUMENTS.terms, LEGAL_DOCUMENTS.cookies, LEGAL_DOCUMENTS.data_deletion];

/** Versão atual: a mais recente. Uma minuta nunca é tratada como vigente. */
export function currentVersion(slug: LegalSlug): LegalVersion {
  return LEGAL_DOCUMENTS[slug].versions[0];
}

export function findVersion(slug: LegalSlug, version: string | undefined): LegalVersion | null {
  if (!version) return currentVersion(slug);
  return LEGAL_DOCUMENTS[slug].versions.find(item => item.version === version) ?? null;
}

export function isInForce(version: LegalVersion, now = new Date()): boolean {
  return version.status === "published" && version.effectiveDate !== null && new Date(`${version.effectiveDate}T00:00:00-03:00`) <= now;
}

export function hashOf(slug: LegalSlug, version?: string): string | null {
  const found = findVersion(slug, version);
  return found ? contentHash(found) : null;
}
