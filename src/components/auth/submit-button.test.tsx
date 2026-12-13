import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const status = { pending: false };
vi.mock("react-dom", async (orig) => ({ ...(await orig<typeof import("react-dom")>()), useFormStatus: () => ({ pending: status.pending }) }));
import { SubmitButton } from "./submit-button";

describe("SubmitButton", () => {
  it("is enabled at rest", () => {
    status.pending = false;
    const html = renderToStaticMarkup(<SubmitButton>Criar conta</SubmitButton>);
    expect(html).toContain("Criar conta");
    expect(html).not.toContain(" disabled=");
  });
  it("disables itself and says what is happening while the form is being sent", () => {
    status.pending = true;
    const html = renderToStaticMarkup(<SubmitButton pending="Criando conta…">Criar conta</SubmitButton>);
    expect(html).toContain(" disabled=");
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("Criando conta…");
  });
  it("stays disabled when the caller disables it", () => {
    status.pending = false;
    expect(renderToStaticMarkup(<SubmitButton disabled>Criar conta</SubmitButton>)).toContain(" disabled=");
  });
  it("supports a descriptive accessible name while preserving the visible label", () => {
    status.pending = false;
    const html = renderToStaticMarkup(<SubmitButton ariaLabel="Entrar com segurança">Entrar</SubmitButton>);
    expect(html).toContain('aria-label="Entrar com segurança"');
    expect(html).toContain(">Entrar</button>");
  });
});
