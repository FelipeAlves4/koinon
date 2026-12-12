// Sonda de isolamento do perfil WA-LAB. Roda num contêiner descartável conectado SOMENTE à rede wa-lab: a mesma posição da Evolution.
// Imprime "PASS/FAIL descrição" (nunca segredos, cabeçalhos nem corpos) e sai com 1 se algo falhar.
// Entrada (ambiente): PROBE_TARGETS="nome=ip:porta ..." (endereços reais dos serviços da homologação); PROBE_SECRET_FILE (opcional; segredo do webhook).
import dns from "node:dns/promises";
import fs from "node:fs";
import net from "node:net";

let failed = 0;
const report = (ok, text) => { console.log(`${ok ? "PASS" : "FAIL"} ${text}`); if (!ok) failed = 1; };
const HOOK = "http://wa-gw:9000/api/v1/communication/whatsapp/evolution/webhook";
const status = async (method, url, { headers = {}, body } = {}) => {
  try {
    const r = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(6000) });
    const text = await r.text();
    return { status: r.status, text };
  } catch (e) { return { status: 0, error: String(e.cause?.code || e.name) }; }
};
const connects = (host, port) => new Promise((resolve) => {
  const s = net.connect({ host, port, timeout: 2500 });
  s.once("connect", () => { s.destroy(); resolve(true); });
  s.once("timeout", () => { s.destroy(); resolve(false); });
  s.once("error", () => resolve(false));
});
const event = JSON.stringify({ event: "connection.update", instance: "probe-instance", data: { state: "open" }, date_time: new Date().toISOString() });
const json = { "content-type": "application/json" };

// 1. O que o portão deixa passar do lado da Evolution: um método, um caminho.
let r = await status("POST", HOOK, { headers: { ...json, "x-salmo23-webhook-secret": "x".repeat(40) }, body: event });
report(r.status === 401, `webhook com segredo errado recusado (401; veio ${r.status})`);
r = await status("POST", HOOK, { headers: json, body: event });
report(r.status === 401, `webhook sem segredo recusado (401; veio ${r.status})`);
if (process.env.PROBE_SECRET_FILE) {
  const secret = fs.readFileSync(process.env.PROBE_SECRET_FILE, "utf8").trim();
  r = await status("POST", HOOK, { headers: { ...json, "x-salmo23-webhook-secret": secret }, body: event });
  report(r.status === 200 && /accepted/.test(r.text), `webhook com o segredo correto aceito de forma uniforme (200 accepted; veio ${r.status})`);
}
r = await status("POST", HOOK, { headers: { ...json, "x-salmo23-webhook-secret": "x".repeat(40) }, body: "a".repeat(1_200_000) });
report(r.status === 413, `corpo de 1,2 MB recusado (413; veio ${r.status})`);
for (const [method, path] of [["GET", "/api/v1/communication/whatsapp/evolution/webhook"], ["PUT", "/api/v1/communication/whatsapp/evolution/webhook"],
  ["POST", "/api/v1/communication/whatsapp/evolution/webhook/x"], ["POST", "/health/ready"], ["GET", "/health/ready"], ["GET", "/api/v1/me"],
  ["GET", "/api/v1/communication/organizations"], ["POST", "/api/v1/communication/organizations/x/channels"], ["GET", "/"]]) {
  r = await status(method, `http://wa-gw:9000${path}`, { headers: json, body: method === "GET" ? undefined : "{}" });
  report(r.status === 404, `${method} ${path} não chega à api (404; veio ${r.status})`);
}
// 2. O portão não é um proxy aberto para o outro lado: o que a api pode pedir à Evolution é uma lista fechada.
for (const [method, path] of [["DELETE", "/instance/delete/x"], ["GET", "/chat/findChats/x"], ["POST", "/settings/set/x"], ["GET", "/"]]) {
  r = await status(method, `http://wa-gw:9100${path}`);
  report(r.status === 403, `${method} ${path} recusado pelo portão (403; veio ${r.status})`);
}
// 3. A Evolution não enxerga mais nada: nomes não resolvem...
for (const host of ["api", "web", "db", "auth", "rest", "edge", "hml-supabase.internal", "tools"]) {
  let resolved = true;
  try { await dns.lookup(host); } catch { resolved = false; }
  report(!resolved, `nome ${host} não resolve a partir da rede wa-lab`);
}
// ... endereços reais não respondem ...
for (const item of (process.env.PROBE_TARGETS || "").split(/\s+/).filter(Boolean)) {
  const [label, addr] = item.split("=");
  const [host, port] = addr.split(":");
  report(!(await connects(host, Number(port))), `${label} (${host}:${port}) inalcançável a partir da rede wa-lab`);
}
// ... e não há internet por esta rede.
for (const [host, port] of [["1.1.1.1", 443], ["8.8.8.8", 53]]) {
  report(!(await connects(host, port)), `internet (${host}:${port}) inalcançável pela rede wa-lab`);
}
process.exit(failed);
