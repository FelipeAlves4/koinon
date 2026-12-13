"use client";
import { useMemo } from "react";
import { CommunicationCenter } from "@/components/communication-center/center";
import type { CenterApi } from "@/lib/whatsapp-center-client";
import type { Channel, ChannelMessage } from "@/domain/whatsapp-center";

const now = () => new Date().toISOString();
const ok = <T,>(data: T) => Promise.resolve({ ok: true as const, data });

// Controle de testes (PX 05): contadores e falhas determinísticas para o pareamento. Só existe nesta rota de desenvolvimento.
type Ctl = { calls: { pairing: number; get: number; inflight: number; maxInflight: number }; failPairing: number; failGet: number; ttlMs: number; getDelayMs: number; pairingDelayMs: number; connectOnGet: number };
declare global { interface Window { __cc?: Ctl } }
const control = (): Ctl => (window.__cc ??= { calls: { pairing: 0, get: 0, inflight: 0, maxInflight: 0 }, failPairing: 0, failGet: 0, ttlMs: 120_000, getDelayMs: 0, pairingDelayMs: 0, connectOnGet: 0 });
const pause = (ms: number, signal?: AbortSignal) => new Promise<boolean>(resolve => {
  if (!ms) return resolve(true);
  const timer = setTimeout(() => resolve(!signal?.aborted), ms);
  signal?.addEventListener("abort", () => { clearTimeout(timer); resolve(false); }, { once: true });
});
const failure = (status: number, error: string) => ({ ok: false as const, status, error });

function fakeApi(): CenterApi {
  let channel: Channel | null = null;
  const messages: ChannelMessage[] = [];
  const events: { id: string; type: string; description: string; state: null; messageId: null; createdAt: string }[] = [];
  const log = (type: string, description: string) => events.unshift({ id: `e${events.length}`, type, description, state: null, messageId: null, createdAt: now() });
  const set = (state: Channel["state"]) => { channel = { ...channel!, state, lastChangeAt: now() }; return channel; };
  const poll = async (_id?: string, signal?: AbortSignal) => {
    const c = control(); c.calls.get++; c.calls.inflight++; c.calls.maxInflight = Math.max(c.calls.maxInflight, c.calls.inflight);
    const alive = await pause(c.getDelayMs, signal); c.calls.inflight--;
    if (!alive) return failure(0, "aborted");
    if (c.failGet > 0) { c.failGet--; return failure(503, "provider_unavailable"); }
    if (c.connectOnGet > 0 && --c.connectOnGet === 0) set("connected");
    return { ok: true as const, data: channel! };
  };
  return {
    providers: () => ok({ items: [{ provider: "mock" as const }] }),
    list: () => ok({ items: channel ? [channel] : [] }),
    create: () => { channel = { id: "11111111-1111-4111-8111-111111111111", provider: "mock", state: "awaiting_pairing", simulated: true, lastChangeAt: now(), lastFailure: null, capabilities: { qrPairing: true, deliveryReceipts: true, officialApi: false } }; log("channel_created", "Conexão criada"); return ok(channel); },
    get: poll,
    // The real pairing dialog polls through POST /refresh; expose that call through the
    // fixture's historical `get` counter so PX 05 still measures cadence and overlap.
    refresh: poll,
    pairing: async (_id?: string, signal?: AbortSignal) => {
      const c = control();
      await Promise.resolve();
      if (signal?.aborted) return failure(0, "aborted"); // StrictMode (dev) monta, desmonta e monta de novo: só conta o pedido que seguiu
      c.calls.pairing++;
      if (!(await pause(c.pairingDelayMs, signal))) return failure(0, "aborted");
      if (c.failPairing > 0) { c.failPairing--; return failure(503, "provider_unavailable"); }
      log("pairing_requested", "Pareamento solicitado");
      return { ok: true as const, data: { code: "SALMO23-SIMULATED-QR-DEMO-FIXTURE", simulated: true, expiresAt: new Date(Date.now() + c.ttlMs).toISOString() } };
    },
    disconnect: () => { log("disconnected", "Conexão desconectada"); return ok(set("disconnected")); },
    messages: () => ok({ items: messages, nextCursor: null, limit: 20 }),
    events: () => ok({ items: events, nextCursor: null, limit: 20 }),
    summary: () => ok({ simulated: true, processed: messages.length, delivered: messages.filter(m => m.state === "delivered").length, pending: messages.filter(m => m.state === "accepted").length, failed: 0, uncertain: 0, received: 0 }),
    recipients: () => ok({ items: [{ id: "p1", name: "Maria Souza (sintética)" }, { id: "p2", name: "João Lima (sintético)" }] }),
    send: (_id: string, _key: string, body: { purpose: string; text: string }) => { messages.unshift({ id: `m${messages.length}`, direction: "outbound", state: "accepted", simulated: true, purpose: body.purpose as ChannelMessage["purpose"], recipient: "Maria Souza (sintética)", contentStored: false, length: body.text.length, failure: null, createdAt: now(), updatedAt: now() }); log("message_accepted", "Mensagem aceita pelo provedor"); return ok({ id: "m", state: "accepted", created: true }); },
    simulate: (_id: string, body: { kind: string }) => {
      if (body.kind === "complete_pairing") { set("connected"); log("state_changed", "Estado da conexão alterado"); }
      else if (messages[0]) { messages[0] = { ...messages[0], state: body.kind === "read" ? "read" : body.kind === "failed" ? "failed" : "delivered" }; }
      return ok({ outcome: "processed" });
    },
  } as unknown as CenterApi;
}

export function CentralFixture() {
  const api = useMemo(() => fakeApi(), []);
  return <CommunicationCenter organizationId="00000000-0000-4000-8000-000000000001" simulationEnabled api={api} />;
}
