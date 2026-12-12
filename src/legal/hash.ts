import { createHash } from "node:crypto";
import type { LegalVersion } from "./types";

/**
 * Hash do conteúdo publicado: documento, versão e seções. Fica de fora o que muda sem mudar o texto
 * (status, data de vigência, resumo), para que publicar uma minuta aprovada não altere o hash.
 */
export function contentHash(version: Pick<LegalVersion, "document" | "version" | "sections">): string {
  const canonical = JSON.stringify({ document: version.document, version: version.version, sections: version.sections });
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}
