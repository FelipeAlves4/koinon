"use client";
import { useMemo } from "react";
import { CommunicationCenter } from "@/components/communication-center/center";
import type { CenterApi } from "@/lib/whatsapp-center-client";
import type { Channel, ChannelMessage } from "@/domain/whatsapp-center";

const now = () => new Date().toISOString();
const ok = <T,>(data: T) => Promise.resolve({ ok: true as const, data });

function fakeApi(): CenterApi {
  let channel: Channel | null = null;
  const messages: ChannelMessage[] = [];
  const events: { id: string; type: string; description: string; state: null; messageId: null; createdAt: string }[] = [];
  const log = (type: string, description: string) => events.unshift({ id: `e${events.length}`, type, description, state: null, messageId: null, createdAt: now() });
  const set = (state: Channel["state"]) => { channel = { ...channel!, state, lastChangeAt: now() }; return channel; };
  return {
    list: () => ok({ items: channel ? [channel] : [] }),
    create: () => { channel = { id: "11111111-1111-4111-8111-111111111111", provider: "mock", state: "awaiting_pairing", simulated: true, lastChangeAt: now(), lastFailure: null, capabilities: { qrPairing: true, deliveryReceipts: true, officialApi: false } }; log("channel_created", "Conexão criada"); return ok(channel); },
    get: () => ok(channel!), refresh: () => ok(channel!),
    pairing: () => { log("pairing_requested", "Pareamento solicitado"); return ok({ code: "SALMO23-SIMULATED-QR-DEMO-FIXTURE", simulated: true, expiresAt: new Date(Date.now() + 120_000).toISOString() }); },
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
