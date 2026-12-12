// PX 05 · proxy TLS descartável SÓ para medir o build de produção contra o Supabase local do CI.
// O app recusa, por segurança, Supabase em http fora do modo de desenvolvimento (src/lib/supabase/config.ts); em vez de afrouxar
// essa regra, o CI coloca um certificado autoassinado, válido por 1 dia, na frente do Supabase local. Escuta só em 127.0.0.1.
// Uso: node scripts/ux/tls-proxy.mjs <porta> <http://127.0.0.1:54321> <chave.pem> <cert.pem>
import fs from "node:fs";
import http from "node:http";
import https from "node:https";

const [port, target, keyFile, certFile] = process.argv.slice(2);
const upstream = new URL(target);
https.createServer({ key: fs.readFileSync(keyFile), cert: fs.readFileSync(certFile) }, (req, res) => {
  const out = http.request({ host: upstream.hostname, port: upstream.port, path: req.url, method: req.method, headers: { ...req.headers, host: upstream.host } }, (r) => { res.writeHead(r.statusCode ?? 502, r.headers); r.pipe(res); });
  out.on("error", () => { res.writeHead(502); res.end(); });
  req.pipe(out);
}).listen(Number(port), "127.0.0.1", () => console.log(`tls-proxy https://localhost:${port} -> ${target}`));
