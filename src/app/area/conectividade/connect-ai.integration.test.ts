import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), getUser: vi.fn(), getSession: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({
  rpc: mocks.rpc, auth: { getUser: mocks.getUser, getSession: mocks.getSession },
}) }));
vi.mock("@/lib/pilot-auth", () => ({ getPilotSession: async () => ({
  state: "active", memberships: [{ organization_id: org, role: "gestor", active: true }],
}) }));

import { loadConnectHistory, processConnectMessage } from "./actions";

const org = "11111111-1111-4111-8111-111111111111";
const user = "22222222-2222-4222-8222-222222222222";
let server: ChildProcess;
let port: number;
const messages: { id: string; role: "user" | "assistant"; content: string; created_at: string }[] = [];
const replies = new Map<string, string>();

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const socket = net.createServer();
    socket.listen(0, "127.0.0.1", () => {
      const address = socket.address();
      if (!address || typeof address === "string") return reject(new Error("no port"));
      const selected = address.port;
      socket.close(() => resolve(selected));
    });
  });
}

beforeAll(async () => {
  port = await freePort();
  const root = process.cwd();
  const venvPython = path.join(root, "backend", ".venv", "Scripts", "python.exe");
  const python = process.env.KOINON_TEST_PYTHON ??
    (process.platform === "win32" && existsSync(venvPython) ? venvPython : "python");
  server = spawn(python, ["backend/tests/connect_ai_fixture_server.py", String(port)], {
    cwd: root, env: { ...process.env, PYTHONPATH: path.join(root, "backend") }, stdio: "ignore",
  });
  process.env.BACKEND_API_BASE_URL = `http://127.0.0.1:${port}`;
  process.env.KOINON_AI_CONNECT_ENABLED = "true";
  process.env.KOINON_AI_MEMORY_SECRET = "synthetic-shared-secret-at-least-thirty-two-chars";
  mocks.getUser.mockResolvedValue({ data: { user: { id: user, is_anonymous: false } }, error: null });
  mocks.getSession.mockResolvedValue({ data: { session: { access_token: "synthetic-jwt" } }, error: null });
  mocks.rpc.mockImplementation(async (name: string, args: Record<string, string>) => {
    if (name === "connect_history") return { data: {
      conversation_id: messages.length ? org : null, conversations: [], messages,
      pending_action: null,
    }, error: null };
    if (name === "connect_ai_exchange") {
      if (!replies.has(args.p_request_id)) {
        replies.set(args.p_request_id, args.p_answer);
        messages.push(
          { id: `u-${args.p_request_id}`, role: "user", content: args.p_message,
            created_at: "2026-12-05" },
          { id: `a-${args.p_request_id}`, role: "assistant", content: args.p_answer,
            created_at: "2026-12-05" },
        );
      }
      return { data: { conversation_id: org, text: replies.get(args.p_request_id),
        status: "answered" },
        error: null };
    }
    throw new Error(`unexpected RPC ${name}`);
  });
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/health/live`);
      if (response.ok) return;
    } catch { /* wait for Flask */ }
    if (server.exitCode !== null) throw new Error("synthetic Flask server exited");
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw new Error("synthetic Flask server did not start");
});
afterAll(() => { server?.kill(); });

describe("Connect → BFF → Flask → tools with synthetic memory", () => {
  it("returns a real mock repository count and reloads the ordered conversation", async () => {
    const question = "Quantos visitantes recebemos neste mês?";
    const first = await processConnectMessage(org, undefined, question,
      "33333333-3333-4333-8333-333333333333");
    expect(first.text).toContain("4 visitantes");
    const replay = await processConnectMessage(org, undefined, question,
      "33333333-3333-4333-8333-333333333333");
    expect(replay.text).toBe(first.text);
    expect(messages).toHaveLength(2);
    const history = await loadConnectHistory(org, org);
    expect(history.messages.map(item => item.role)).toEqual(["user", "assistant"]);
    expect(history.messages[1].content).toBe(first.text);
    for (const [index, question, expected] of [
      [4, "Quantos acompanhamentos estão pendentes?", "7 acompanhamentos"],
      [5, "Quais são as tarefas atrasadas?", "7 tarefas"],
      [6, "Como estão os indicadores da igreja?", "7 pessoas"],
    ] as const) {
      const reply = await processConnectMessage(org, org, question,
        `${index}4444444-4444-4444-8444-444444444444`);
      expect(reply.text).toContain(expected);
    }
    const reloaded = await loadConnectHistory(org, org);
    expect(reloaded.messages.map(item => item.role)).toEqual([
      "user", "assistant", "user", "assistant", "user", "assistant", "user", "assistant",
    ]);
  });
  it("rejects an invalid token at Flask", async () => {
    mocks.getSession.mockResolvedValueOnce({ data: { session: { access_token: "bad" } },
      error: null });
    await expect(processConnectMessage(org, org, "Como estão os indicadores da igreja?",
      "44444444-4444-4444-8444-444444444444")).rejects.toThrow("Sessão inválida");
  });
});
