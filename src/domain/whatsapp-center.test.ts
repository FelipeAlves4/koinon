import { describe, expect, it } from "vitest";
import {
  canDisconnect, canPair, canSend, canSimulateReceipt, channelStateLabels, contextualAction, createSendIntent,
  currentChannel, failureText, isLive, isOfficial, messageStateLabels, providerLabel, secondsLeft, templatePreview,
  type Channel, type ChannelState,
} from "./whatsapp-center";

const channel = (state: ChannelState, over: Partial<Channel> = {}): Channel => ({
  id: "c1", provider: "mock", state, simulated: true, lastChangeAt: null, lastFailure: null,
  capabilities: { qrPairing: true, deliveryReceipts: true, officialApi: false }, ...over,
});

describe("labels", () => {
  it("uses the product wording for every state", () => {
    expect(channelStateLabels).toEqual({
      disconnected: "Desconectado", connecting: "Conectando", awaiting_pairing: "Aguardando pareamento",
      connected: "Conectado", degraded: "Conexão instável", failed: "Falha na conexão",
    });
    expect(Object.values(messageStateLabels)).toEqual(["Pendente", "Processando", "Aceita", "Enviada", "Entregue", "Lida", "Falhou", "Entrega incerta", "Cancelada"]);
  });
  it("tells instability apart from disconnection", () => {
    expect(failureText(channel("degraded"))).toMatch(/instável/);
    expect(failureText(channel("disconnected"))).toBeNull();
    expect(failureText(channel("failed"))).toMatch(/nova conexão/);
  });
});

describe("available actions", () => {
  it("only allows what the state and capabilities permit", () => {
    expect(canSend(channel("connected"))).toBe(true);
    expect(canSend(channel("awaiting_pairing"))).toBe(false);
    expect(canPair(channel("awaiting_pairing"))).toBe(true);
    expect(canPair(channel("connected"))).toBe(false);
    expect(canPair(channel("awaiting_pairing", { capabilities: { qrPairing: false, deliveryReceipts: true, officialApi: true } }))).toBe(false);
    expect(canDisconnect(channel("disconnected"))).toBe(false);
    expect(canDisconnect(channel("degraded"))).toBe(true);
  });
  it("lets simulated receipts move only messages that can still advance", () => {
    expect(canSimulateReceipt("accepted")).toBe(true);
    expect(canSimulateReceipt("delivered")).toBe(false);
    expect(canSimulateReceipt("failed")).toBe(false);
  });
  it("picks the live connection, else the latest, and a sensible next action", () => {
    expect(currentChannel([channel("disconnected", { id: "old" }), channel("connected", { id: "live" })])?.id).toBe("live");
    expect(currentChannel([channel("failed", { id: "latest" }), channel("disconnected", { id: "older" })])?.id).toBe("latest");
    expect(currentChannel([])).toBeNull();
    expect(isLive(channel("failed"))).toBe(false);
    expect(contextualAction(null).action).toBe("create");
    expect(contextualAction(channel("awaiting_pairing")).action).toBe("pair");
    expect(contextualAction(channel("connected")).action).toBe("send");
    expect(contextualAction(channel("failed")).action).toBe("reconnect");
  });
});

describe("official channel", () => {
  const base: Channel = { id: "c", provider: "cloud", state: "connected", simulated: false, lastChangeAt: null, lastFailure: null, capabilities: { qrPairing: false, deliveryReceipts: true, officialApi: true } };
  it("is labelled as the official API and cannot be paired", () => {
    expect(isOfficial(base)).toBe(true);
    expect(providerLabel(base)).toBe("WhatsApp oficial (Meta Cloud API)");
    expect(providerLabel({ ...base, provider: "evolution" })).toBe("WhatsApp (modo não oficial)");
    expect(providerLabel({ ...base, simulated: true })).toBe("WhatsApp simulado");
    expect(canPair({ ...base, state: "awaiting_pairing" })).toBe(false);
  });
  it("shows template positions as blanks, never member data", () => {
    expect(templatePreview("Olá, {{1}}! Bem-vindo a {{2}}.")).toBe("Olá, [1]! Bem-vindo a [2].");
  });
});

describe("send intent", () => {
  it("reuses the key for the same request and renews it when the request changes", () => {
    let n = 0;
    const intent = createSendIntent(() => `key-${++n}`);
    const first = intent.keyFor("p|c|oi");
    expect(intent.keyFor("p|c|oi")).toBe(first);      // retry after a transport failure
    expect(intent.keyFor("p|c|oi!")).not.toBe(first);  // edited content is another intent
    intent.reset();
    expect(intent.keyFor("p|c|oi!")).toBe("key-3");     // a completed send starts a new intent
  });
});

describe("pairing countdown", () => {
  it("counts down to zero and ignores missing expiry", () => {
    const now = Date.parse("2026-12-09T12:00:00Z");
    expect(secondsLeft("2026-12-09T12:00:30Z", now)).toBe(30);
    expect(secondsLeft("2026-12-09T11:59:00Z", now)).toBe(0);
    expect(secondsLeft(null, now)).toBeNull();
  });
});
