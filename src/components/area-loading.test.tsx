import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AreaLoadingShell, PageLoading } from "./area-loading";
import { resolveAreaLoading } from "./area-route-loading";

describe("resolveAreaLoading", () => {
  it("usa o título e o formato do destino", () => {
    expect(resolveAreaLoading("/area")).toEqual({ title: "Visão geral", variant: "dashboard" });
    expect(resolveAreaLoading("/area/pessoas")).toEqual({ title: "Pessoas", variant: "people" });
    expect(resolveAreaLoading("/area/cuidado")).toEqual({ title: "Cuidado Pastoral", variant: "board" });
    expect(resolveAreaLoading("/area/conta")).toEqual({ title: "Formas de acesso", variant: "form" });
  });
  it("trata ficha, aviso aberto e editor como detalhe", () => {
    expect(resolveAreaLoading("/area/pessoas/abc").variant).toBe("detail");
    expect(resolveAreaLoading("/area/avisos/abc")).toEqual({ title: "Avisos da comunidade", variant: "detail" });
    expect(resolveAreaLoading("/area/jornadas/editor").variant).toBe("detail");
  });
  it("cai em um formato neutro para rota desconhecida ou ausente", () => {
    expect(resolveAreaLoading("/area/novo-modulo")).toEqual({ title: "Espaço de trabalho", variant: "cards" });
    expect(resolveAreaLoading(null).variant).toBe("dashboard");
  });
});

describe("esperas", () => {
  it("o shell de espera mostra o título real, anuncia o carregamento e esconde os blocos de leitores de tela", () => {
    const html = renderToStaticMarkup(<AreaLoadingShell title="Pessoas" variant="people" />);
    expect(html).toContain("<h1>Pessoas</h1>");
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('role="status"');
    expect(html).toContain("Carregando Pessoas. Aguarde.");
    expect(html).toContain('class="area-content" aria-hidden="true"');
    expect(html).not.toContain("slow-loading-notice");
  });
  it("cada formato renderiza sem erro", () => {
    for (const variant of ["dashboard", "people", "list", "board", "detail", "form", "cards"] as const) expect(renderToStaticMarkup(<AreaLoadingShell title="X" variant={variant} />)).toContain("k-skeleton");
  });
  it("a espera de página avisa leitores de tela", () => {
    expect(renderToStaticMarkup(<PageLoading label="Carregando a plataforma. Aguarde." />)).toContain("Carregando a plataforma. Aguarde.");
  });
});
