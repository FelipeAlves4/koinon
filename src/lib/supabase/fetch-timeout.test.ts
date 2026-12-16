import { describe, expect, it, vi } from "vitest";
import { fetchWithDataTimeout } from "./fetch-timeout";

const hang = (_: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
  init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
});

describe("fetchWithDataTimeout", () => {
  it("devolve 504 (não repetível) para consultas de dados que não respondem", async () => {
    const response = await fetchWithDataTimeout(30, hang as typeof fetch)("https://x.test/rest/v1/people");
    expect(response.status).toBe(504);
    expect((await response.json()).message).toMatch(/demorou demais/);
  });
  it("não aplica timeout à autenticação", async () => {
    const base = vi.fn(async (_: RequestInfo | URL, init?: RequestInit) => { expect(init?.signal).toBeUndefined(); return new Response("{}"); });
    await fetchWithDataTimeout(30, base as unknown as typeof fetch)("https://x.test/auth/v1/user");
    expect(base).toHaveBeenCalledOnce();
  });
  it("respeita o sinal de cancelamento de quem chamou", async () => {
    const controller = new AbortController();
    const pending = fetchWithDataTimeout(5_000, hang as typeof fetch)("https://x.test/rest/v1/people", { signal: controller.signal });
    controller.abort(new Error("cancelado"));
    await expect(pending).rejects.toThrow("cancelado");
  });
});
