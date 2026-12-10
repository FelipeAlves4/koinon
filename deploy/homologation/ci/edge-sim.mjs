// SOMENTE CI (homologation-validation.yml): simula o `tailscale serve` da fase 2 na frente da borda local do koinon-hml.
//  - termina HTTPS com um certificado de uma CA descartável gerada pelo próprio job (a CA é confiada pelo Chromium e pelo Node; nada é desligado);
//  - preserva o Host original e acrescenta X-Forwarded-For / -Proto / -Host, como o `tailscale serve` faz;
//  - encaminha para http://127.0.0.1:<porta da borda>. Escuta só em 127.0.0.1. Não grava cookies, tokens nem corpos.
// Uso: node edge-sim.mjs <porta-https> <porta-da-borda> <chave.pem> <cert.pem>
import fs from "node:fs";
import http from "node:http";
import https from "node:https";

const [listen, target, keyFile, certFile] = process.argv.slice(2);
if (!listen || !target || !keyFile || !certFile) throw new Error("uso: edge-sim.mjs <porta-https> <porta-da-borda> <chave> <cert>");

https.createServer({ key: fs.readFileSync(keyFile), cert: fs.readFileSync(certFile) }, (req, res) => {
  const client = (req.socket.remoteAddress ?? "").replace(/^::ffff:/, "");
  const headers = {
    ...req.headers,
    "x-forwarded-for": client,
    "x-forwarded-proto": "https",
    "x-forwarded-host": req.headers.host ?? "",
  };
  const out = http.request({ host: "127.0.0.1", port: Number(target), path: req.url, method: req.method, headers }, (upstream) => {
    res.writeHead(upstream.statusCode ?? 502, upstream.headers);
    upstream.pipe(res);
    console.log(`${req.method} ${req.url.split("?")[0]} -> ${upstream.statusCode}`);
  });
  out.on("error", (error) => { console.log(`${req.method} ${req.url.split("?")[0]} -> 502 (${error.code})`); res.writeHead(502); res.end(); });
  req.pipe(out);
}).listen(Number(listen), "127.0.0.1", () => console.log(`edge-sim https://127.0.0.1:${listen} -> http://127.0.0.1:${target}`));
