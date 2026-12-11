import { contentHash } from "@/legal/hash";
import { currentVersion, LEGAL_DOCUMENTS } from "@/legal/registry";
import type { PendingDocument } from "@/lib/legal/pending";

/** Dados sintéticos para a prévia: os mesmos documentos e rotas reais, sem consulta ao banco. */
export function previewDocuments(): PendingDocument[] {
  return (["terms", "privacy"] as const).map(slug => {
    const kind = LEGAL_DOCUMENTS[slug].acceptanceKind!;
    return { slug, version: currentVersion(slug).version, hash: contentHash(currentVersion(slug)), kind, title: LEGAL_DOCUMENTS[slug].title, route: LEGAL_DOCUMENTS[slug].route };
  });
}
