// SOMENTE CI: sonda executada DENTRO do contêiner `web` (rede interna core), por stdin: node --input-type=module - < auth-probe.mjs
// Prova, com a verificação TLS ligada (NODE_EXTRA_CA_CERTS = CA interna do Caddy): GoTrue emite ES256, o JWKS publica só a chave pública,
// a assinatura confere, o PostgREST aceita o JWT e isola as organizações, e o Flask valida o mesmo JWT via JWKS. Nunca imprime tokens.
import crypto from "node:crypto";

const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const password = process.env.E2E_PASSWORD;
const flask = "http://api:8000";
const alpha = "11111111-1111-4111-8111-111111111111";
const beta = "22222222-2222-4222-8222-222222222222";
let failed = 0;
const check = (name, ok, detail = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`); if (!ok) failed++; };
const b64 = (s) => JSON.parse(Buffer.from(s, "base64url").toString());

async function login(email) {
  const response = await fetch(`${base}/auth/v1/token?grant_type=password`, {
    method: "POST", headers: { apikey: anon, "content-type": "application/json" }, body: JSON.stringify({ email, password }),
  });
  const body = await response.json();
  return { status: response.status, token: body.access_token, refresh: body.refresh_token };
}

const a = await login("manager-alpha@koinon.invalid");
const b = await login("manager-beta@koinon.invalid");
check("login do gestor Alfa no Auth interno (HTTPS, CA verificada)", a.status === 200 && !!a.token, `HTTP ${a.status}`);
check("login do gestor Beta", b.status === 200 && !!b.token, `HTTP ${b.status}`);
const wrong = await fetch(`${base}/auth/v1/token?grant_type=password`, {
  method: "POST", headers: { apikey: anon, "content-type": "application/json" }, body: JSON.stringify({ email: "manager-alpha@koinon.invalid", password: password + "x" }),
});
check("senha errada é recusada", wrong.status === 400 || wrong.status === 401, `HTTP ${wrong.status}`);

const [h, p] = a.token.split(".");
const header = b64(h), payload = b64(p);
check("token emitido com ES256", header.alg === "ES256", `alg=${header.alg} typ=${header.typ} kid=${header.kid ? "presente" : "ausente"}`);
check("issuer = <Supabase interno>/auth/v1", payload.iss === `${base}/auth/v1`, `iss=${payload.iss}`);
check("audience authenticated e papel authenticated", payload.aud === "authenticated" && payload.role === "authenticated");
check("expiração em ≤ 3600 s", payload.exp - payload.iat <= 3600, `${payload.exp - payload.iat}s`);

const jwksResponse = await fetch(`${base}/auth/v1/.well-known/jwks.json`);
const jwks = await jwksResponse.json();
check("JWKS público acessível pelo Caddy interno", jwksResponse.status === 200 && Array.isArray(jwks.keys) && jwks.keys.length > 0, `${jwks.keys?.length} chave(s)`);
check("JWKS só com chaves EC P-256 públicas (sem 'd', sem oct)", jwks.keys.every((k) => k.kty === "EC" && k.crv === "P-256" && !("d" in k)));
const jwk = jwks.keys.find((k) => k.kid === header.kid);
check("o kid do token está no JWKS", !!jwk);
const verify = (token) => {
  const [hh, pp, sig] = token.split(".");
  return crypto.verify("sha256", Buffer.from(`${hh}.${pp}`), { key: crypto.createPublicKey({ key: jwk, format: "jwk" }), dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64url"));
};
check("assinatura ES256 confere com a chave pública do JWKS", jwk && verify(a.token));
const forged = `${h}.${Buffer.from(JSON.stringify({ ...payload, sub: crypto.randomUUID() })).toString("base64url")}.${a.token.split(".")[2]}`;
check("token adulterado NÃO confere", jwk && !verify(forged));

// PostgREST: aceita o JWT (JWKS com oct + EC) e isola as organizações por RLS
const rest = (token, path) => fetch(`${base}/rest/v1/${path}`, { headers: { apikey: anon, ...(token ? { authorization: `Bearer ${token}` } : {}) } });
const orgsOf = async (token) => { const r = await rest(token, "people?select=organization_id&limit=1000"); return { status: r.status, rows: r.ok ? await r.json() : [] }; };
const ra = await orgsOf(a.token), rb = await orgsOf(b.token);
// Pelo seed oficial (supabase/tests/auth_e2e_seed.sql) manager-alpha é gestor da Alfa E da Beta; o isolamento é provado pelo gestor Beta (só Beta).
const countBy = (rows, org) => rows.filter((x) => x.organization_id === org).length;
check("PostgREST aceita o JWT ES256 do gestor Alfa e devolve exatamente as organizações dos vínculos dele (Alfa e Beta)", ra.status === 200 && countBy(ra.rows, alpha) > 0 && countBy(ra.rows, beta) > 0 && ra.rows.every((x) => x.organization_id === alpha || x.organization_id === beta), `Alfa ${countBy(ra.rows, alpha)} · Beta ${countBy(ra.rows, beta)}`);
check("PostgREST: gestor Beta vê só pessoas da Beta", rb.status === 200 && rb.rows.length > 0 && rb.rows.every((x) => x.organization_id === beta), `${rb.rows.length} linhas`);
const ranon = await orgsOf(null);
check("PostgREST: chave anon sozinha não lê pessoas", ranon.rows.length === 0, `HTTP ${ranon.status}`);
const rforged = await orgsOf(forged);
check("PostgREST recusa token adulterado", rforged.status === 401, `HTTP ${rforged.status}`);

// Flask: valida o JWT por JWKS (o Flask precisou confiar na CA interna para baixá-lo)
const channels = `${flask}/api/v1/communication/organizations/${alpha}/channels`;
const call = async (token, url = channels) => (await fetch(url, { headers: token ? { authorization: `Bearer ${token}` } : {} })).status;
const s1 = await call(a.token), s2 = await call(b.token), s3 = await call(null), s4 = await call(forged), s5 = await call("not-a-jwt");
check("Flask aceita o JWT ES256 do gestor Alfa na organização Alfa", s1 === 200, `HTTP ${s1}`);
check("Flask recusa o gestor Beta na organização Alfa", s2 === 403, `HTTP ${s2}`);
check("Flask recusa requisição sem token", s3 === 401, `HTTP ${s3}`);
check("Flask recusa token adulterado", s4 === 401, `HTTP ${s4}`);
check("Flask recusa texto que não é JWT", s5 === 401, `HTTP ${s5}`);

// Logout: o refresh token deixa de valer
const out = await fetch(`${base}/auth/v1/logout`, { method: "POST", headers: { apikey: anon, authorization: `Bearer ${b.token}` } });
check("logout no Auth (204)", out.status === 204, `HTTP ${out.status}`);
const refreshed = await fetch(`${base}/auth/v1/token?grant_type=refresh_token`, { method: "POST", headers: { apikey: anon, "content-type": "application/json" }, body: JSON.stringify({ refresh_token: b.refresh }) });
check("depois do logout o refresh token é recusado", refreshed.status >= 400, `HTTP ${refreshed.status}`);

console.log(failed === 0 ? "\nSONDA: tudo comprovado" : `\nSONDA: ${failed} verificação(ões) falharam`);
process.exit(failed === 0 ? 0 : 1);
