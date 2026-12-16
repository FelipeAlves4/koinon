import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("exigência do aceite no servidor", () => {
  it("as portas de entrada autenticadas passam pelo mesmo portão, qualquer que seja o provedor de login", () => {
    // pilot-auth e member-community buscam o aceite em paralelo com a sessão, mas decidem pelo mesmo portão.
    expect(read("src/lib/pilot-auth.ts")).toContain("enforceLegalAcceptance(await");
    expect(read("src/lib/member-community.ts")).toContain("enforceLegalAcceptance(legal)");
    expect(read("src/lib/area-data.ts")).toContain("requireLegalAcceptance");
  });

  it("o portão falha fechado e não depende do formulário de login", () => {
    const gate = read("src/lib/legal/acceptance.ts");
    expect(gate).toContain('state: "unavailable"');
    expect(gate).toMatch(/state !== "clear"\) redirect\("\/aceite"\)/);
    expect(read("src/app/login/actions.ts")).not.toContain("legal");
  });

  it("a ação de aceite refaz a consulta no servidor e nunca recebe usuário nem hash do cliente", () => {
    const action = read("src/app/aceite/actions.ts");
    expect(action).toContain("loadPendingLegal()");
    expect(action).toContain("missingConfirmations");
    expect(action).not.toMatch(/form\.get\("(user|hash|version|document)/);
  });

  it("a página de aceite oferece duas marcações desmarcadas e links que abrem em outra aba", () => {
    const page = read("src/components/legal/acceptance-card.tsx");
    expect(page).not.toMatch(/defaultChecked|checked=/);
    expect(page).toContain("Li e concordo com os");
    expect(page).toContain("Declaro que estou ciente da");
    expect(page.match(/target="_blank" rel="noopener"/g)?.length).toBe(2);
  });
});

describe("prévia de desenvolvimento do aceite", () => {
  it("só existe em desenvolvimento, usa o componente real e não registra aceite", () => {
    const page = read("src/app/visual-test/aceite/page.tsx"), actions = read("src/app/visual-test/aceite/actions.ts");
    expect(page).toContain('NODE_ENV !== "development"');
    expect(actions.match(/NODE_ENV !== "development"/g)?.length).toBe(2);
    expect(page).toContain("AcceptanceCard");
    expect(read("src/app/aceite/page.tsx")).toContain("AcceptanceCard");
    for (const source of [page, actions, read("src/app/visual-test/aceite/fixture.ts")]) expect(source).not.toMatch(/rpc\(|accept_legal_document|createClient|getSessionUser/);
  });
});

describe("portão de aceite no banco (LEGAL 01B)", () => {
  const code = read("supabase/migrations/20261220120000_legal_01_acceptance_and_requests.sql").split("\n").filter(line => !line.trim().startsWith("--")).join("\n");
  it("reaproveita o helper de autorização existente em vez de duplicar regras", () => {
    expect(code).toMatch(/create or replace function koinon_private\.is_non_anonymous\(\)[\s\S]*koinon_private\.legal_gate_ok\(\)/);
    expect(code).not.toMatch(/create or replace function koinon_private\.(has_active_membership|is_platform_administrator|is_active_organization)/);
  });
  it("só estreita: política restritiva e nenhum drop de política ou permissão", () => {
    expect(code).toMatch(/create policy connect_messages_legal_gate[\s\S]*as restrictive/);
    expect(code).not.toMatch(/drop policy|alter policy|grant (insert|update|delete)|bypassrls/i);
  });
  it("aceite, pedidos de titular e lista de igrejas ficam fora do portão", () => {
    const submit = code.slice(code.indexOf("create function public.submit_data_subject_request"), code.indexOf("create function public.cancel_data_subject_request"));
    expect(submit).not.toContain("has_active_membership");
    const orgs = code.slice(code.indexOf("create function public.my_request_organizations"), code.indexOf("create function koinon_private.legal_gate_ok"));
    expect(orgs).not.toMatch(/has_active_membership|is_non_anonymous|legal_gate_ok/);
  });
  it("as referências de identidade são canônicas, nunca auth.users", () => {
    expect(code).not.toContain("auth.users");
    expect(code.match(/references koinon_private\.identities \(id\)/g)?.length).toBe(2);
  });
  it("os testes SQL usam operações públicas e o inventário está no CI", () => {
    for (const file of ["legal_01.sql", "legal_01c.sql"]) expect(read(`supabase/tests/${file}`).split("\n").filter(line => !line.trim().startsWith("--")).join("\n")).not.toMatch(/koinon_private\.assert_(people_manager|care_)/);
    const ci = read(".github/workflows/ci.yml");
    expect(ci).toContain("supabase/tests/legal_01c.sql");
    expect(read("supabase/tests/legal_01c.sql")).toContain("ungated SECURITY DEFINER functions in public");
  });
  it("o teste de identidade espera 34 FKs canônicas e continua barrando auth.users", () => {
    const test = read("supabase/tests/auth_01b1_identity.sql");
    expect(test).toContain("canonical_fks <> 34");
    expect(test).toContain("operational FK still references auth.users");
  });
});

describe("migration LEGAL 01", () => {
  // Comentários explicam a política e citam os termos proibidos; só o código executável conta.
  const sql = read("supabase/migrations/20261220120000_legal_01_acceptance_and_requests.sql").split("\n").filter(line => !line.trim().startsWith("--")).join("\n");
  it("não guarda IP, fingerprint nem user-agent", () => {
    expect(sql).not.toMatch(/\b(ip_address|inet|fingerprint|user_agent|useragent)\b/i);
  });
  it("a identidade e a hora vêm do servidor, não de parâmetros", () => {
    expect(sql).toContain("koinon_private.current_identity_id()");
    expect(sql).not.toMatch(/accept_legal_document\([^)]*p_user/);
    expect(sql).not.toMatch(/accept_legal_document\([^)]*p_accepted_at/);
  });
  it("tabelas sem escrita direta e com RLS; funções fora do anon", () => {
    for (const table of ["legal_document_versions", "legal_acceptances", "data_subject_requests", "data_subject_request_events"]) {
      expect(sql).toContain(`alter table public.${table} enable row level security`);
      expect(sql).toMatch(new RegExp(`revoke all on public.${table} from public, anon, authenticated`));
    }
    expect(sql).not.toMatch(/grant (insert|update|delete)/i);
    expect((sql.match(/from public, anon, service_role/g) ?? []).length).toBeGreaterThanOrEqual(5);
    expect(sql).not.toMatch(/grant execute[^;]*to anon/i);
  });
  it("registros de evidência são imutáveis", () => {
    expect(sql).toContain("legal_versions_immutable");
    expect(sql).toContain("legal_acceptances_guard");
    expect(sql).toContain("dsr_events_immutable");
  });
});
