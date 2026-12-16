// Linha do tempo das chamadas upstream de UMA rota (backend sintético). Uso: node scripts/perf/timeline.mjs /area
import https from "node:https"; import http from "node:http";
const BASE = process.env.APP_URL ?? "http://localhost:3100", FAKE = process.env.FAKE_URL ?? "https://localhost:54329";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 3600;
const jwt = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: "22222222-2222-4222-8222-222222222222", exp, role: "authenticated", aud: "authenticated" })}.sig`;
const cookie = `sb-localhost-auth-token=base64-${b64({ access_token: jwt, refresh_token: "r", expires_at: exp, expires_in: 3600, token_type: "bearer", user: { id: "22222222-2222-4222-8222-222222222222", aud: "authenticated", email: "g@t.local", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" } })}`;
const fetchText = (url, headers, lib) => new Promise((r, j) => lib.get(url, { headers, rejectUnauthorized: false }, (res) => { let s = ""; res.on("data", (c) => (s += c)); res.on("end", () => r(s)); }).on("error", j));
const route = process.argv[2] ?? "/area";
await fetchText(`${FAKE}/__stats`, {}, https); await fetchText(BASE + route, { cookie }, http); await fetchText(`${FAKE}/__stats`, {}, https);
const t0 = Date.now(); await fetchText(BASE + route, { cookie }, http); const total = Date.now() - t0;
const calls = JSON.parse(await fetchText(`${FAKE}/__stats`, {}, https)); const base = calls[0]?.t ?? t0;
console.log(`${route}: total ${total} ms, ${calls.length} chamadas`);
for (const c of calls) console.log(`+${String(c.t - base).padStart(4)} ms  ${c.m.padEnd(4)} ${c.p}`);
