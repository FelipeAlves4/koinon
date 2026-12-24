import { describe, expect, it } from "vitest";
import { COOKIE_POLICY_VERSION } from "@/lib/consent/client";
import { contentHash } from "./hash";
import { LEGAL_DOCUMENTS, LEGAL_LIST, currentVersion, findVersion, isInForce } from "./registry";
import type { Block } from "./types";

const text = (blocks: Block[]) => blocks.flatMap(block => block.type === "p" || block.type === "pending" ? [block.text] : block.type === "ul" ? block.items : [...block.head, ...block.rows.flat()]).join("\n");
const allText = (slug: keyof typeof LEGAL_DOCUMENTS) => currentVersion(slug).sections.map(section => `${section.title}\n${text(section.blocks)}`).join("\n");

describe("documentos legais", () => {
  it("expõe os quatro documentos nas rotas públicas pedidas", () => {
    expect(LEGAL_LIST.map(item => item.route).sort()).toEqual(["/cookies", "/exclusao-de-dados", "/privacidade", "/termos-de-uso"]);
  });

  it("cada versão tem hash SHA-256 estável e sensível ao conteúdo", () => {
    for (const document of LEGAL_LIST) for (const version of document.versions) {
      expect(contentHash(version)).toMatch(/^[0-9a-f]{64}$/);
      expect(contentHash(version)).toBe(contentHash(structuredClone(version)));
    }
    const terms = currentVersion("terms");
    const edited = { ...terms, sections: terms.sections.map((section, index) => index ? section : { ...section, title: `${section.title}.` }) };
    expect(contentHash(edited)).not.toBe(contentHash(terms));
    // Publicar uma minuta aprovada (status e vigência) não muda o hash do texto.
    expect(contentHash({ ...terms, status: "published", effectiveDate: "2027-01-01" } as typeof terms)).toBe(contentHash(terms));
  });

  it("minutas não são vigentes e não carregam dados jurídicos inventados", () => {
    for (const document of LEGAL_LIST) {
      const version = currentVersion(document.slug);
      expect(version.status).toBe("draft");
      expect(version.effectiveDate).toBeNull();
      expect(isInForce(version)).toBe(false);
      const body = allText(document.slug);
      expect(body).not.toMatch(/\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/);
      expect(body).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
      expect(body).not.toMatch(/\b\d+ (dias|meses|anos)\b.*(retenção|armazen)/i);
    }
  });

  it("política e termos deixam as pendências explícitas", () => {
    for (const slug of ["terms", "privacy", "data_deletion"] as const) {
      expect(currentVersion(slug).sections.flatMap(section => section.blocks).some(block => block.type === "pending")).toBe(true);
    }
    expect(allText("privacy")).toMatch(/encarregado/i);
  });

  it("não declara certificações nem integrações inexistentes como ativas", () => {
    const privacy = allText("privacy");
    expect(privacy).not.toMatch(/ISO ?27001|SOC ?2|certificad[ao]/i);
    expect(privacy).toMatch(/Evolution API[^\n]*[\s\S]*?Não habilitada comercialmente/);
    expect(allText("cookies")).toMatch(/Não usamos cookies de análise de desempenho nem de marketing/);
  });

  it("a Política explica a importação por planilha e não atribui ao titular o consentimento declarado pela igreja", () => {
    const privacy = allText("privacy");
    expect(privacy).toMatch(/importação por planilha/i);
    expect(privacy).toContain("data de nascimento");
    expect(privacy).toContain("O arquivo é lido no navegador e não é enviado nem guardado");
    expect(privacy).toContain("já vem marcada");
    expect(privacy).toContain("declaração do gestor");
    expect(privacy).toMatch(/PARAR/);
    expect(privacy).not.toContain("Mensagens só são enviadas a quem consentiu");
  });

  it("ids de seção são únicos e a versão segue MAJOR.MINOR.PATCH", () => {
    for (const document of LEGAL_LIST) for (const version of document.versions) {
      const ids = version.sections.map(section => section.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(version.version).toMatch(/^\d+\.\d+\.\d+$/);
    }
  });

  it("consulta de versão anterior e inexistente", () => {
    expect(findVersion("terms", undefined)).toBe(currentVersion("terms"));
    expect(findVersion("terms", "9.9.9")).toBeNull();
  });

  it("só Termos e Privacidade exigem aceite; cookies e exclusão apenas informam", () => {
    expect(LEGAL_DOCUMENTS.terms.acceptanceKind).toBe("terms_acceptance");
    expect(LEGAL_DOCUMENTS.privacy.acceptanceKind).toBe("privacy_acknowledgement");
    expect(LEGAL_DOCUMENTS.cookies.acceptanceKind).toBeNull();
    expect(LEGAL_DOCUMENTS.data_deletion.acceptanceKind).toBeNull();
  });

  it("a versão usada pelo navegador é a atual da política de cookies", () => {
    expect(COOKIE_POLICY_VERSION).toBe(currentVersion("cookies").version);
  });

  it("a Política de Cookies lista exatamente os itens que o código grava", () => {
    const body = allText("cookies");
    for (const item of ["s23_consent", "koinon:workspace:sidebar-collapsed:v1", "koinon:demo:v1", "koinon-fb-signed-out"]) expect(body).toContain(item);
  });
});
