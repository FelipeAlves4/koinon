import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CommunicationCenter } from "./center";
import { EmptyConnection } from "./shared";
import type { CenterApi } from "@/lib/whatsapp-center-client";

vi.mock("@/app/area/comunicacao/evolution-actions", () => ({ getEvolutionTerms: vi.fn(), acceptEvolutionTerms: vi.fn() }));
vi.mock("@/components/signup-qr", () => ({ qrSvg: () => "<svg/>" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const api = {} as CenterApi;

describe("communication center shell", () => {
  it("renders an accessible tablist with the six areas and a loading panel", () => {
    const html = renderToStaticMarkup(createElement(CommunicationCenter, { organizationId: "o1", simulationEnabled: true, api }));
    for (const name of ["Visão geral", "Campanhas", "Mensagens", "Modelos", "Conexões", "Atividade"]) expect(html).toContain(name);
    expect(html).toContain('role="tablist"');
    expect(html).toContain('aria-selected="true"');
    expect(html).toContain('role="tabpanel"');
    expect(html).toContain('aria-label="Carregando"');
  });
  it("offers a first step when there is no connection", () => {
    const html = renderToStaticMarkup(createElement(EmptyConnection, { onGo: () => undefined }));
    expect(html).toContain("Nenhuma conexão ainda");
    expect(html).toContain("Ir para Conexões");
  });
});
