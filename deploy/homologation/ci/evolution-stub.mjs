// SOMENTE CI: dublê MÍNIMO da API da Evolution (nenhum WhatsApp, nenhuma rede externa). Reproduz só o que importa para provar a rede:
// exige a Origin autorizada (como o CORS_ORIGIN da Evolution 2.3.8) e a chave `apikey`; atende as 7 operações que o adaptador usa;
// guarda a URL e o cabeçalho de segredo registrados em /webhook/set e, por /__fire (só local), dispara um evento de volta, como a Evolution faria.
// Não registra cabeçalhos nem corpos; /__seen devolve apenas "MÉTODO caminho" para provar o que o portão deixou chegar.
import http from "node:http";

const ORIGIN = process.env.STUB_ORIGIN;
const KEY = process.env.STUB_KEY;
const ASYNC_MARKER = process.env.STUB_ASYNC_MARKER;
const WEEKLY_MARKER = process.env.STUB_WEEKLY_MARKER;
if (!ORIGIN || !KEY) { console.error("STUB_ORIGIN e STUB_KEY são obrigatórios"); process.exit(2); }
const seen = [];
let asyncMarkerRequests = 0;
let weeklyMarkerRequests = 0;
let sendSequence = 0;
let hook = null;

const send = (res, status, body) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };

http.createServer((req, res) => {
  const url = new URL(req.url, "http://stub");
  const local = req.socket.remoteAddress === "127.0.0.1" || req.socket.remoteAddress === "::1" || req.socket.remoteAddress === "::ffff:127.0.0.1";
  if (url.pathname.startsWith("/__")) {   // controle do CI: só pelo loopback do próprio contêiner
    if (!local) return send(res, 404, {});
    if (url.pathname === "/__seen") return send(res, 200, seen);
    if (url.pathname === "/__campaign_seen") return send(res, 200, { asyncMarkerRequests, ...(WEEKLY_MARKER ? { weeklyMarkerRequests } : {}) });
    if (url.pathname === "/__fire") {
      if (!hook) return send(res, 409, { error: "sem webhook registrado" });
      const bad = url.searchParams.get("bad") === "1";
      const headers = { "content-type": "application/json", ...(hook.headers || {}) };
      if (bad) headers["x-salmo23-webhook-secret"] = "x".repeat(40);
      const body = JSON.stringify({ event: "connection.update", instance: "probe-instance", data: { state: "open" }, date_time: new Date().toISOString() });
      fetch(hook.url, { method: "POST", headers, body, signal: AbortSignal.timeout(8000) })
        .then(async (r) => send(res, 200, { status: r.status, body: (await r.text()).slice(0, 80) }))
        .catch((e) => send(res, 200, { status: 0, error: String(e.cause && e.cause.code || e.name) }));
      return;
    }
    return send(res, 404, {});
  }
  seen.push(`${req.method} ${url.pathname.split("/").slice(0, 3).join("/")}`);
  if (req.headers.origin !== ORIGIN) return send(res, 500, { statusCode: 500, message: "Not allowed by CORS" });
  if (req.headers.apikey !== KEY) return send(res, 401, { status: 401, error: "Unauthorized" });
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const p = url.pathname;
    if (req.method === "GET" && p === "/instance/fetchInstances") return send(res, 200, []);
    if (req.method === "POST" && p === "/instance/create") return send(res, 201, { instance: { instanceName: "probe-instance", status: "created" }, qrcode: {} });
    if (req.method === "GET" && p.startsWith("/instance/connectionState/")) return send(res, 200, { instance: { instanceName: "probe-instance", state: "connecting" } });
    if (req.method === "GET" && p.startsWith("/instance/connect/")) return send(res, 200, { count: 0 });
    if (req.method === "DELETE" && p.startsWith("/instance/logout/")) return send(res, 200, { status: "SUCCESS" });
    if (req.method === "POST" && p.startsWith("/message/sendText/")) {
      let body;
      try { body = JSON.parse(Buffer.concat(chunks).toString()); } catch { body = null; }
      if (ASYNC_MARKER && typeof body?.text === "string" && body.text.includes(ASYNC_MARKER)) {
        asyncMarkerRequests += 1;
      }
      if (WEEKLY_MARKER && typeof body?.text === "string" && body.text.includes(WEEKLY_MARKER)) {
        weeklyMarkerRequests += 1;
      }
      sendSequence += 1;
      return send(res, 201, { key: { id: `STUB-${sendSequence}` }, status: "PENDING" });
    }
    if (req.method === "POST" && p.startsWith("/webhook/set/")) {
      try { const w = JSON.parse(Buffer.concat(chunks).toString()).webhook; hook = { url: w.url, headers: w.headers }; } catch { return send(res, 400, {}); }
      return send(res, 200, { webhook: { enabled: true } });
    }
    return send(res, 404, { message: "Cannot " + req.method + " " + p });
  });
}).listen(Number(process.env.STUB_PORT || 8080), "0.0.0.0");
