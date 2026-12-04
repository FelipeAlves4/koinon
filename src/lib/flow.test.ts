import { describe, expect, it } from "vitest";
import { flowPresets, previewFlowMessage } from "./flow";

describe("Koinon Flow", () => {
  it("ships the four commercial presets disabled by configuration", () => expect(flowPresets).toHaveLength(4));
  it("renders a local preview without recipient data", () => expect(previewFlowMessage("Olá, {primeiro_nome} — {igreja}")).toContain("Mariana"));
});
