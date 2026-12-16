// Mede, contra o backend SINTÉTICO (fake-supabase.mjs), o tempo de resposta (primeiro byte e total)
// e quantas chamadas upstream cada rota faz. Uso: node scripts/perf/measure.mjs [rotas...]
import https from "node:https";
import http from "node:http";

const BASE = process.env.APP_URL ?? "http://localhost:3100";
const FAKE = process.env.FAKE_URL ?? "https://localhost:54329";
const RUNS = Number(process.env.RUNS ?? 7);
const routes = process.argv.slice(2).length ? process.argv.slice(2) : ["/area", "/area/pessoas", "/area/cuidado", "/area/jornadas", "/area/comunicacao", "/comunidade", "/platform"];

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 3600;
const jwt = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: "22222222-2222-4222-8222-222222222222", exp, role: "authenticated", aud: "authenticated" })}.sig`;
const session = { access_token: jwt, refresh_token: "r", expires_at: exp, expires_in: 3600, token_type: "bearer", user: { id: "22222222-2222-4222-8222-222222222222", aud: "authenticated", email: "gestor@teste.local", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" } };
const cookie = `sb-localhost-auth-token=base64-${b64(session)}`;

const get = (url, headers = {}) => new Promise((resolve, reject) => {
  const lib = url.startsWith("https") ? https : http;
  const t0 = performance.now(); let ttfb = 0; let size = 0;
  const req = lib.get(url, { headers, rejectUnauthorized: false }, (res) => {
    res.on("data", (c) => { if (!ttfb) ttfb = performance.now() - t0; size += c.length; });
    res.on("end", () => resolve({ status: res.statusCode, ttfb, total: performance.now() - t0, size, location: res.headers.location }));
  });
  req.on("error", reject);
});
const stats = async () => JSON.parse((await new Promise((r, j) => https.get(`${FAKE}/__stats`, { rejectUnauthorized: false }, (res) => { let s = ""; res.on("data", (c) => (s += c)); res.on("end", () => r(s)); }).on("error", j)))); 
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

console.log(`app=${BASE} runs=${RUNS}`);
console.log("rota".padEnd(22), "status", "TTFB(ms)", "total(ms)", "auth/user", "rest+rpc", "KB");
for (const route of routes) {
  await stats(); await get(BASE + route, { cookie }); await stats(); // aquece e zera
  const tt = [], tot = []; let st = 0, kb = 0, auth = 0, rest = 0, loc;
  for (let i = 0; i < RUNS; i++) {
    await stats();
    const r = await get(BASE + route, { cookie });
    const calls = await stats();
    tt.push(r.ttfb); tot.push(r.total); st = r.status; kb = r.size / 1024; loc = r.location;
    auth = calls.filter((c) => c.p === "/auth/v1/user").length; rest = calls.filter((c) => c.p.startsWith("/rest/")).length;
  }
  console.log(route.padEnd(22), String(st).padEnd(6), median(tt).toFixed(0).padStart(8), median(tot).toFixed(0).padStart(9), String(auth).padStart(9), String(rest).padStart(8), kb.toFixed(0).padStart(4), loc ? `-> ${loc}` : "");
}
