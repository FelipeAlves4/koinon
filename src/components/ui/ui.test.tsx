import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Button } from "./button";
import { Field } from "./field";
import { StateMessage, type StateKind } from "./feedback";
import { SectionNav, Tabs, nextTabIndex } from "./tabs";

const items = [{ id: "a", label: "Um" }, { id: "b", label: "Dois" }, { id: "c", label: "Três" }];

describe("nextTabIndex", () => {
  it("anda com as setas, dá a volta e vai ao início e ao fim", () => {
    expect(nextTabIndex("ArrowRight", 0, 3)).toBe(1);
    expect(nextTabIndex("ArrowRight", 2, 3)).toBe(0);
    expect(nextTabIndex("ArrowLeft", 0, 3)).toBe(2);
    expect(nextTabIndex("Home", 2, 3)).toBe(0);
    expect(nextTabIndex("End", 0, 3)).toBe(2);
    expect(nextTabIndex("Enter", 1, 3)).toBe(-1);
  });
});

describe("Tabs", () => {
  const html = renderToStaticMarkup(<Tabs idPrefix="x" label="Seções" value="b" onChange={() => {}} items={items} />);
  it("usa a semântica de abas com tabindex móvel", () => {
    expect(html).toContain('role="tablist"');
    expect(html).toContain('aria-label="Seções"');
    expect((html.match(/role="tab"/g) ?? []).length).toBe(3);
    expect(html).toMatch(/id="x-tab-b"[^>]*aria-selected="true"/);
    expect(html).toContain('aria-controls="x-panel-b"');
    expect(html).not.toContain('aria-controls="x-panel-a"');
    expect((html.match(/tabindex="0"/g) ?? []).length).toBe(1);
    expect((html.match(/tabindex="-1"/g) ?? []).length).toBe(2);
  });
});

describe("SectionNav", () => {
  it("são links de âncora, não abas", () => {
    const html = renderToStaticMarkup(<SectionNav label="Seções do perfil" items={items.map(i => ({ ...i, href: `#${i.id}` }))} current="b" />);
    expect(html).toContain("<nav");
    expect(html).not.toContain('role="tab"');
    expect(html).not.toContain('role="tablist"');
    expect(html).toContain('href="#a"');
    expect(html).toMatch(/aria-current="location"/);
  });
});

describe("Button", () => {
  it("em carregamento avisa, bloqueia clique repetido e mantém o texto", () => {
    const html = renderToStaticMarkup(<Button loading>Salvar</Button>);
    expect(html).toContain('data-loading="true"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("disabled");
    expect(html).toContain("Salvar");
  });
  it("usa as classes de tamanho do sistema", () => {
    expect(renderToStaticMarkup(<Button>Ok</Button>)).toContain("button-md");
    expect(renderToStaticMarkup(<Button size="sm" variant="secondary">Ok</Button>)).toContain("button-sm button-secondary".split(" ")[0]);
    expect(renderToStaticMarkup(<Button size="icon" aria-label="Fechar">x</Button>)).toContain('aria-label="Fechar"');
  });
});

describe("Field", () => {
  it("liga rótulo, ajuda e erro ao controle", () => {
    const html = renderToStaticMarkup(<Field label="Nome" help="Como na identidade" error="Informe o nome."><input className="field" /></Field>);
    const id = /for="([^"]+)"/.exec(html)![1];
    expect(html).toContain(`id="${id}"`);
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain(`aria-describedby="${id}-help ${id}-error"`);
    expect(html).toContain('role="alert"');
  });
  it("sem erro não marca o campo como inválido", () => {
    const html = renderToStaticMarkup(<Field label="Nome"><input className="field" /></Field>);
    expect(html).not.toContain("aria-invalid");
    expect(html).not.toContain("aria-describedby");
  });
});

describe("StateMessage", () => {
  const kinds: StateKind[] = ["loading", "success", "warning", "error", "info", "empty", "unavailable"];
  it.each(kinds)("%s traz rótulo em texto, não só cor", kind => {
    const html = renderToStaticMarkup(<StateMessage kind={kind} title="Título">Detalhe</StateMessage>);
    expect(html).toContain(`data-kind="${kind}"`);
    expect(html).toContain("sr-only");
    expect(html).toContain("Título");
  });
  it("erro é role=alert e carregando é status ocupado", () => {
    expect(renderToStaticMarkup(<StateMessage kind="error" title="x" />)).toContain('role="alert"');
    const loading = renderToStaticMarkup(<StateMessage kind="loading" title="x" />);
    expect(loading).toContain('role="status"');
    expect(loading).toContain('aria-busy="true"');
  });
});
