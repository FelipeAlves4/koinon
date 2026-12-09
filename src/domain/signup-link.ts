import { z } from "zod";

// Mirrors koinon_private.normalize_signup_config; the database is authoritative.
export const SIGNUP_ICONS = ["👋", "🙏", "⛪", "💚", "🌱", "📖", "🎉", "🤝"] as const;
/** Every value keeps at least 4.5:1 against white text. */
export const SIGNUP_COLORS = {
  verde: { label: "Verde", value: "#176b59" },
  floresta: { label: "Floresta", value: "#14532d" },
  oliva: { label: "Oliva", value: "#4d5f23" },
  petroleo: { label: "Petróleo", value: "#155e63" },
  grafite: { label: "Grafite", value: "#2f3e3a" },
} as const;
export const SIGNUP_ORIGINS = {
  culto: "Culto", evento: "Evento", celula: "Célula ou pequeno grupo", site: "Site",
  "redes-sociais": "Redes sociais", convite: "Convite de alguém", outro: "Outro",
} as const;
export const REVIEW_REASONS = {
  ambiguous_match: "Contato já usado em outro cadastro. Nada foi criado nem alterado.",
  consent_confirmation: "Pediu contato, mas já tinha cadastro. Confirme o consentimento com a pessoa.",
  assignee_inactive: "Responsável padrão inativo. A jornada não foi iniciada.",
  journey_unavailable: "Jornada arquivada. A jornada não foi iniciada.",
  open_journey: "Já havia uma jornada aberta, que foi mantida.",
  journey_confirmation: "Já tinha cadastro. Confirme com a pessoa antes de iniciar a jornada.",
  consent_and_journey_confirmation: "Já tinha cadastro. Confirme com a pessoa o contato e a jornada antes de agir.",
  extra_phone: "Telefone diferente do WhatsApp. Só o WhatsApp foi salvo no cadastro.",
} as const;

const keys = <T extends Record<string, unknown>>(value: T) => Object.keys(value) as [keyof T & string, ...(keyof T & string)[]];
const requirement = z.enum(["off", "optional", "required"]);
const optIn = z.enum(["off", "optional"]);

export const signupConfigSchema = z.strictObject({
  title: z.string().trim().min(1, "Informe o título do link.").max(80),
  icon: z.enum(SIGNUP_ICONS),
  color: z.enum(keys(SIGNUP_COLORS)),
  welcome: z.string().trim().max(300),
  thanks: z.string().trim().max(300),
  congregationId: z.uuid().nullable(),
  assigneeId: z.uuid().nullable(),
  origin: z.enum(keys(SIGNUP_ORIGINS)),
  defaultMode: z.enum(["quick", "full"]),
  allowModeSwitch: z.boolean(),
  fields: z.strictObject({ phone: requirement, whatsapp: requirement, email: requirement, heardFrom: requirement, firstVisit: optIn, wantsContact: optIn }),
  journeyMode: z.enum(["none", "auto", "choice"]),
  journeys: z.array(z.strictObject({
    key: z.uuid(), definitionId: z.uuid("Selecione a jornada."),
    title: z.string().trim().min(1, "Informe o título público da jornada.").max(80),
    description: z.string().trim().max(200),
  })).max(6),
});
export type SignupConfig = z.infer<typeof signupConfigSchema>;

export const emptySignupConfig = (congregationId: string | null, assigneeId: string | null): SignupConfig => ({
  title: "Quero me cadastrar", icon: "👋", color: "verde", welcome: "Que bom ter você aqui! Deixe seu contato.",
  thanks: "Recebemos seu cadastro. Obrigado!", congregationId, assigneeId, origin: "culto", defaultMode: "quick", allowModeSwitch: false,
  fields: { phone: "off", whatsapp: "required", email: "optional", heardFrom: "optional", firstVisit: "optional", wantsContact: "optional" },
  journeyMode: "none", journeys: [],
});

/** Accepts Brazilian formats or full international numbers; null when unusable. */
export function normalizePhone(input: string): string | null {
  const trimmed = input.trim();
  if (!/^\+?[\d\s().-]+$/.test(trimmed)) return null;
  const digits = trimmed.replace(/\D/g, "");
  const full = trimmed.startsWith("+") ? digits : digits.length === 10 || digits.length === 11 ? `55${digits}` : "";
  return /^[1-9]\d{7,14}$/.test(full) ? `+${full}` : null;
}

const publicSchema = z.object({
  churchName: z.string(), congregationName: z.string(), version: z.number().int(),
  title: z.string(), icon: z.string(), color: z.enum(keys(SIGNUP_COLORS)), welcome: z.string(), thanks: z.string(),
  defaultMode: z.enum(["quick", "full"]), allowModeSwitch: z.boolean(), fields: signupConfigSchema.shape.fields,
  journeys: z.array(z.object({ key: z.uuid(), title: z.string(), description: z.string() })),
});
export type PublicSignupLink = z.infer<typeof publicSchema>;
export const parsePublicLink = (value: unknown) => publicSchema.safeParse(value).data ?? null;

export const QUICK_FIELDS: SignupConfig["fields"] = { phone: "off", whatsapp: "required", email: "off", heardFrom: "off", firstVisit: "off", wantsContact: "optional" };

export const signupSubmissionSchema = z.strictObject({
  version: z.number().int().positive(),
  mode: z.enum(["quick", "full"]),
  idempotencyKey: z.uuid(),
  /** Honeypot: hidden from people, filled by naive bots. */
  website: z.string().max(200).optional(),
  data: z.strictObject({
    name: z.string().trim().min(2).max(160),
    phone: z.string().max(30).optional(), whatsapp: z.string().max(30).optional(),
    email: z.email().max(254).optional(), heardFrom: z.enum(keys(SIGNUP_ORIGINS)).optional(),
    firstVisit: z.boolean().optional(), wantsContact: z.boolean().optional(), journey: z.uuid().optional(),
  }),
});
