import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(), getUser: vi.fn(), getSession: vi.fn(), getAiAnswer: vi.fn(),
  getPilotSession: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({
  rpc: mocks.rpc, auth: { getUser: mocks.getUser, getSession: mocks.getSession },
}) }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/backend-api", () => ({ getAiAnswer: mocks.getAiAnswer }));
vi.mock("@/lib/pilot-auth", () => ({ getPilotSession: mocks.getPilotSession }));

import { loadConnectHistory, processConnectMessage } from "./actions";

const org = "11111111-1111-4111-8111-111111111111";
const user = "22222222-2222-4222-8222-222222222222";
const id = "33333333-3333-4333-8333-333333333333";
const question = "Quantos visitantes recebemos neste mês?";
let stored: { role: string; content: string; id: string; created_at: string }[];

beforeEach(() => {
  vi.resetAllMocks();
  process.env.KOINON_AI_CONNECT_ENABLED = "true";
  process.env.KOINON_AI_MEMORY_SECRET = "test-secret-with-at-least-thirty-two-characters";
  stored = [];
  mocks.getPilotSession.mockResolvedValue({ state: "active", memberships: [
    { organization_id: org, role: "gestor", active: true },
  ] });
  mocks.getUser.mockResolvedValue({ data: { user: { id: user, is_anonymous: false } }, error: null });
  mocks.getSession.mockResolvedValue({ data: { session: { access_token: "synthetic-jwt" } }, error: null });
  mocks.getAiAnswer.mockResolvedValue({ ok: true, data: {
    answer: "4 visitantes no mês iniciado em 2026-12-01.", provider: "mock", model: "connect-mock",
  } });
  mocks.rpc.mockImplementation(async (name: string, args: Record<string, unknown>) => {
    if (name === "connect_history") return { data: {
      conversation_id: stored.length ? id : null, conversations: [],
      messages: stored, pending_action: null,
    }, error: null };
    if (name === "connect_ai_exchange") {
      if (!stored.length) stored = [
        { id: "u", role: "user", content: String(args.p_message), created_at: "2026-12-05" },
        { id: "a", role: "assistant", content: String(args.p_answer), created_at: "2026-12-05" },
      ];
      return { data: { conversation_id: id, text: stored[1].content, status: "answered" }, error: null };
    }
    throw new Error(`Unexpected RPC: ${name}`);
  });
});

describe("Connect AI BFF", () => {
  it("forwards the user's JWT and persists an ordered, replayable turn", async () => {
    const first = await processConnectMessage(org, undefined, question, id);
    const replay = await processConnectMessage(org, undefined, question, id);
    const history = await loadConnectHistory(org, id);
    expect(first.text).toContain("4 visitantes");
    expect(replay).toEqual(first);
    expect(history.messages.map(message => message.role)).toEqual(["user", "assistant"]);
    expect(mocks.getAiAnswer).toHaveBeenCalledWith(org, "synthetic-jwt", question, [], id);
    expect(mocks.rpc).toHaveBeenCalledWith("connect_ai_exchange", expect.objectContaining({
      p_organization_id: org, p_request_id: id, p_signature: expect.any(String),
    }));
  });
  it("rejects a different organization before contacting Flask", async () => {
    await expect(processConnectMessage("other", undefined, question, id)).rejects.toThrow("não autorizada");
    expect(mocks.getAiAnswer).not.toHaveBeenCalled();
  });
  it("does not persist an unavailable backend result", async () => {
    mocks.getAiAnswer.mockResolvedValue({ ok: false, status: 503 });
    await expect(processConnectMessage(org, undefined, question, id)).rejects.toThrow("indisponível");
    expect(mocks.rpc).not.toHaveBeenCalledWith("connect_ai_exchange", expect.anything());
  });
});
