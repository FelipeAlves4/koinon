// Backend Supabase SINTÉTICO, só para medir custo de renderização no servidor.
// Não usa nem toca dados reais. Latência por requisição configurável (FAKE_DELAY_MS).
// Uso: node scripts/perf/fake-supabase.mjs   (HTTPS autoassinado em https://localhost:54329)
import https from "node:https";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PORT = Number(process.env.FAKE_PORT ?? 54329);
const DELAY = Number(process.env.FAKE_DELAY_MS ?? 60);
// FAKE_MODE=error: consultas de dados respondem 500. FAKE_MODE=hang: consultas de dados nunca respondem.
const MODE = process.env.FAKE_MODE ?? "ok";
const dir = mkdtempSync(join(tmpdir(), "fake-sb-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", join(dir, "k.pem"), "-out", join(dir, "c.pem"), "-days", "2", "-subj", "/CN=localhost"], { stdio: "ignore" });

const ORG = "11111111-1111-4111-8111-111111111111";
const USER = "22222222-2222-4222-8222-222222222222";
const log = [];
const tables = {
  organization_memberships: () => [{ organization_id: ORG, role: "gestor", active: true }],
  organizations: () => [{ id: ORG, name: "Igreja de Teste" }],
};
const send = (res, status, body, extra = {}) => {
  res.writeHead(status, { "content-type": "application/json", ...extra });
  res.end(JSON.stringify(body));
};
https.createServer({ key: readFileSync(join(dir, "k.pem")), cert: readFileSync(join(dir, "c.pem")) }, (req, res) => {
  const url = new URL(req.url, "https://localhost");
  if (url.pathname === "/__stats") { const out = log.splice(0); return send(res, 200, out); }
  const started = Date.now();
  log.push({ t: started, m: req.method, p: url.pathname });
  if (MODE === "hang" && url.pathname.startsWith("/rest/v1/") && !/organization_memberships|legal_pending|my_member/.test(url.pathname)) return;
  setTimeout(() => {
    if (MODE === "error" && url.pathname.startsWith("/rest/v1/") && !/organization_memberships|legal_pending|my_member/.test(url.pathname)) return send(res, 500, { message: "falha simulada" });
    if (url.pathname === "/auth/v1/user") return send(res, 200, { id: USER, aud: "authenticated", role: "authenticated", email: "gestor@teste.local", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" });
    if (url.pathname.startsWith("/rest/v1/rpc/")) return send(res, 200, url.pathname.endsWith("my_member_churches") ? [] : []);
    if (url.pathname.startsWith("/rest/v1/")) {
      const table = url.pathname.split("/").pop();
      const rows = tables[table]?.() ?? [];
      const range = req.method === "HEAD" || /count=/.test(String(req.headers.prefer ?? "")) ? { "content-range": `*/${rows.length}` } : {};
      if (req.method === "HEAD") { res.writeHead(200, range); return res.end(); }
      return send(res, 200, rows, range);
    }
    send(res, 404, {});
  }, DELAY);
}).listen(PORT, () => console.log(`fake supabase em https://localhost:${PORT} (delay ${DELAY} ms)`));
