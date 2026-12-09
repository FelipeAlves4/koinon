import { normalizePhone, signupSubmissionSchema } from "@/domain/signup-link";
import { clientAddress, isSameOrigin, noStore } from "@/lib/auth/request-guard";
import { submitSignup } from "@/lib/signup-gateway";

const MAX_BODY = 4096;
// One answer for every accepted case: it never tells whether a contact exists.
const accepted = () => noStore({ ok: true });
const refused = (status: number, message: string) => noStore({ ok: false, message }, status);
const invalid = () => refused(400, "Confira os campos e tente novamente.");

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  if (!isSameOrigin(request)) return refused(403, "Solicitação não autorizada.");
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return invalid();
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) return refused(413, "Envio grande demais.");
  let json: unknown;
  try {
    const text = await request.text();
    if (new TextEncoder().encode(text).length > MAX_BODY) return refused(413, "Envio grande demais.");
    json = JSON.parse(text);
  } catch { return invalid(); }
  const parsed = signupSubmissionSchema.safeParse(json);
  if (!parsed.success) return invalid();
  const { website, data, ...envelope } = parsed.data;
  if (website) return accepted();
  const phones: Record<string, string> = {};
  for (const field of ["phone", "whatsapp"] as const) {
    const value = data[field];
    if (value === undefined) continue;
    const normalized = normalizePhone(value);
    if (!normalized) return refused(400, "Informe o número com DDD.");
    phones[field] = normalized;
  }
  const status = await submitSignup((await params).slug, clientAddress(request), { ...envelope, data: { ...data, ...phones } });
  if (status === 200) return accepted();
  if (status === 400 || status === 413) return invalid();
  if (status === 404) return refused(404, "Este formulário não está disponível.");
  if (status === 409) return refused(409, "O formulário foi atualizado. Recarregue a página e envie novamente.");
  if (status === 429) return refused(429, "Muitos envios em pouco tempo. Aguarde alguns minutos e tente de novo.");
  return refused(503, "Não foi possível enviar agora. Tente novamente em instantes.");
}
