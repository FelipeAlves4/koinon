/** Estrutura dos documentos legais. O conteúdo é código revisado: o hash publicado é o hash deste conteúdo. */
export type LegalSlug = "terms" | "privacy" | "cookies" | "data_deletion";

export type Block =
  | { type: "p"; text: string }
  | { type: "ul"; items: string[] }
  | { type: "table"; head: string[]; rows: string[][] }
  /** Informação que só a empresa ou o jurídico pode fornecer. Nunca é inventada nem escondida. */
  | { type: "pending"; text: string };

export type Section = { id: string; title: string; blocks: Block[] };

export type LegalVersion = {
  document: LegalSlug;
  /** MAJOR.MINOR.PATCH. Mudança material sobe MAJOR ou MINOR e exige novo aceite; editorial sobe PATCH. */
  version: string;
  /** `draft`: minuta em revisão, não vigente. Só `published` (com data de vigência aprovada) pode ser exigida. */
  status: "draft" | "published";
  /** ISO (AAAA-MM-DD). Nula enquanto o jurídico não aprovar a vigência. */
  effectiveDate: string | null;
  material: boolean;
  summary: string;
  sections: Section[];
};

export type LegalDocument = {
  slug: LegalSlug;
  route: string;
  title: string;
  short: string;
  /** Documento que o usuário precisa aceitar (Termos) ou do qual precisa declarar ciência (Privacidade). */
  acceptanceKind: "terms_acceptance" | "privacy_acknowledgement" | null;
  /** Mais recente primeiro. */
  versions: LegalVersion[];
};
