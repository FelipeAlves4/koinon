import { describe, expect, it } from "vitest";
import { DisabledWahaProvider, SimulatedCommunicationProvider } from "./communication-provider";

describe("communication providers", () => {
  it("simulates without an external request", async () => {
    await expect(new SimulatedCommunicationProvider().send({ idempotencyKey: "a".repeat(64), recipientId: "person", body: "Olá" })).resolves.toMatchObject({ simulated: true, providerMessageId: "sim_aaaaaaaaaaaaaaaaaaaaaaaa" });
  });

  it("keeps WAHA disabled", async () => await expect(new DisabledWahaProvider().send({ idempotencyKey: "a", recipientId: "person", body: "Olá" })).rejects.toThrow("WAHA"));
});
