import { describe, expect, it } from "vitest";
import { isCampaignVisit, landingUrlWith } from "./landing-campaign";

describe("landing campaign", () => {
  it("reconhece parâmetros de campanha", () => {
    expect(isCampaignVisit({ utm_source: "instagram" })).toBe(true);
    expect(isCampaignVisit({ fbclid: "x" })).toBe(true);
    expect(isCampaignVisit({ ref: "parceiro" })).toBe(true);
  });
  it("não trata outros parâmetros como campanha", () => {
    expect(isCampaignVisit({})).toBe(false);
    expect(isCampaignVisit({ next: "/area", error: "expired" })).toBe(false);
  });
  it("preserva todos os parâmetros, inclusive repetidos", () => {
    expect(landingUrlWith({ utm_source: "ig", utm_campaign: "natal", tag: ["a", "b"] })).toBe("/igrejas?utm_source=ig&utm_campaign=natal&tag=a&tag=b");
    expect(landingUrlWith({})).toBe("/igrejas");
  });
});
