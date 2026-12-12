import { contentHash } from "@/legal/hash";
import { LEGAL_DOCUMENTS } from "@/legal/registry";
import type { LegalSlug } from "@/legal/types";

/** Linha devolvida por `public.legal_pending_documents()`. */
export type PendingRow = { document: string; version: string; content_hash: string; acceptance_kind: string };

export type PendingDocument = {
  slug: LegalSlug;
  version: string;
  hash: string;
  kind: "terms_acceptance" | "privacy_acknowledgement";
  title: string;
  route: string;
};

const SLUGS = Object.keys(LEGAL_DOCUMENTS) as LegalSlug[];

/**
 * Cruza o que o banco exige com o texto que esta aplicação publica. Se o hash não bate (código e banco
 * fora de sincronia), o documento não pode ser aceito: o usuário nunca aceita um texto que não viu.
 */
export function resolvePending(rows: PendingRow[]): { documents: PendingDocument[]; unavailable: boolean } {
  const documents: PendingDocument[] = [];
  let unavailable = false;
  for (const row of rows) {
    const slug = SLUGS.find(item => item === row.document);
    const published = slug ? LEGAL_DOCUMENTS[slug].versions.find(item => item.version === row.version) : undefined;
    const kind = row.acceptance_kind;
    if (!slug || !published || (kind !== "terms_acceptance" && kind !== "privacy_acknowledgement") || contentHash(published) !== row.content_hash) {
      unavailable = true;
      continue;
    }
    documents.push({ slug, version: row.version, hash: row.content_hash, kind, title: LEGAL_DOCUMENTS[slug].title, route: LEGAL_DOCUMENTS[slug].route });
  }
  return { documents, unavailable };
}

/** Termos e Política têm marcações separadas: a ciência da política não é aceite dos termos. */
export const CHECKBOX_FIELD: Record<PendingDocument["kind"], string> = {
  terms_acceptance: "accept_terms",
  privacy_acknowledgement: "ack_privacy",
};

export function missingConfirmations(documents: PendingDocument[], form: { get(name: string): FormDataEntryValue | null }): PendingDocument[] {
  return documents.filter(item => form.get(CHECKBOX_FIELD[item.kind]) !== "on");
}
