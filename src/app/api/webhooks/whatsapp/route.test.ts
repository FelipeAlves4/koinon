import { createHmac } from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(() => { throw new Error("o canal do assistente está desligado"); }) }));

const secret = "synthetic-app-secret";
// Spacing and escapes must survive: the signature covers the original bytes.
const raw = '{"object":"whatsapp_business_account",  "entry":[],"x":"\\u00e7 ç"}';
const sign = (value: string) => "sha256=" + createHmac("sha256", secret).update(value).digest("hex");
const post = (signature: string) => POST(new NextRequest("http://localhost/api/webhooks/whatsapp", { method: "POST", body: raw, headers: { "x-hub-signature-256": signature } }));

function enable() {
  vi.stubEnv("KOINON_WHATSAPP_MESSAGING_ENABLED", "true");
  vi.stubEnv("WHATSAPP_APP_SECRET", secret);
  vi.stubEnv("BACKEND_API_BASE_URL", "http://api:8000");
}

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("webhook do WhatsApp", () => {
  it("fica fechado por padrão", async () => {
    expect((await post(sign(raw))).status).toBe(503);
  });
  it("recusa assinatura inválida sem encaminhar", async () => {
    enable();
    const forward = vi.fn();
    vi.stubGlobal("fetch", forward);
    expect((await post(sign(raw + " "))).status).toBe(401);
    expect(forward).not.toHaveBeenCalled();
  });
  it("encaminha os bytes originais pela rede privada", async () => {
    enable();
    const forward = vi.fn(async () => Response.json({ handled: 1, total: 1 }));
    vi.stubGlobal("fetch", forward);
    expect((await post(sign(raw))).status).toBe(200);
    const [url, init] = forward.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.href).toBe("http://api:8000/api/v1/whatsapp/webhook");
    expect(new TextDecoder().decode(init.body as Uint8Array)).toBe(raw);
  });
  it("pede reenvio quando a persistência falha", async () => {
    enable();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 503 })));
    expect((await post(sign(raw))).status).toBe(503);
  });
});
