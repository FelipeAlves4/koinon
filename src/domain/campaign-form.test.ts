import { describe, expect, it } from "vitest";
import { campaignFormSignature, type CampaignFormValues } from "./campaign-form";

const saved: CampaignFormValues = {
  name: "Retiro", provider: "evolution", channelId: "", message: { kind: "livre", purpose: "comunicados", body: "Olá" },
  audience: { personIds: ["a", "b"] }, scheduleMode: "immediate", scheduleLocal: "",
};
const signature = (change: Partial<CampaignFormValues> = {}) => campaignFormSignature({ ...saved, ...change });

describe("campaignFormSignature", () => {
  it("is equal for the same content", () => {
    expect(signature({ audience: { personIds: ["a", "b"] } })).toBe(signature());
  });

  it.each<[string, Partial<CampaignFormValues>]>([
    ["name", { name: "Outro" }],
    ["message", { message: { kind: "livre", purpose: "comunicados", body: "Texto novo" } }],
    ["audience", { audience: { personIds: ["a"] } }],
    ["schedule", { scheduleMode: "scheduled", scheduleLocal: "2027-01-10T10:00" }],
    ["channel", { channelId: "c1" }],
  ])("changes when the %s changes", (_, change) => {
    expect(signature(change)).not.toBe(signature());
  });
});
