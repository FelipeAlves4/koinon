// Prova de envio real de e-mail do Auth de homologação (rede interna, sem dependências). Só roda dentro do serviço `tools` (smtp.sh test-send / test-cleanup).
// MODE=send:    cadastra HML_PROBE_EMAIL (marcado como sonda) -> o Auth precisa EXIGIR confirmação (sem sessão) e enviar o e-mail de confirmação;
//               depois marca o e-mail como confirmado (administração) e pede a recuperação de senha -> e-mail de recuperação.
// MODE=cleanup: remove o usuário HML_PROBE_ID, mas só se ele tiver sido criado como sonda. Nunca imprime senha, chave ou token.
import { randomBytes } from "node:crypto";
const base = process.env.AUTH_URL, service = process.env.HML_SERVICE_KEY, anon = process.env.HML_ANON_KEY;
if (!base || new URL(base).hostname !== "auth" || !service || !anon) throw new Error("Use somente a rede interna do koinon-hml (AUTH_URL=http://auth:9999).");
const call = (path, { method = "GET", key = anon, body } = {}) => fetch(base + path, {
  method, headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined,
}).then(async r => ({ status: r.status, json: await r.json().catch(() => ({})) }));
const fail = (what, r) => { console.log(`FALHOU ${what}: HTTP ${r.status} ${r.json.error_code ?? r.json.code ?? ""}`.trim()); process.exit(1); };

if (process.env.MODE === "cleanup") {
  const id = process.env.HML_PROBE_ID ?? "";
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error("HML_PROBE_ID inválido.");
  const got = await call(`/admin/users/${id}`, { key: service });
  if (got.status !== 200 || got.json.user_metadata?.koinon_smtp_probe !== true) { console.log("RECUSADO: o usuário não é uma sonda de e-mail."); process.exit(1); }
  const del = await call(`/admin/users/${id}`, { method: "DELETE", key: service });
  if (del.status !== 200) fail("remover sonda", del);
  console.log("sonda removida"); process.exit(0);
}

const email = process.env.HML_PROBE_EMAIL ?? "";
if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) || /@koinon\.invalid$/i.test(email)) throw new Error("HML_PROBE_EMAIL inválido (use uma caixa real sua).");
const password = randomBytes(18).toString("base64url");
const signup = await call("/signup", { method: "POST", body: { email, password, data: { koinon_smtp_probe: true } } });
if (signup.status !== 200) fail("cadastro (envio do e-mail de confirmação)", signup);
const user = signup.json.user ?? signup.json;
const confirmationRequired = !signup.json.access_token && !signup.json.session;
console.log(`cadastro=ok confirmacao_exigida=${confirmationRequired} id=${user.id ?? ""}`);
if (!confirmationRequired) { console.log("ATENÇÃO: o Auth devolveu sessão sem confirmação (autoconfirmação ainda ligada)."); process.exit(2); }
const confirm = await call(`/admin/users/${user.id}`, { method: "PUT", key: service, body: { email_confirm: true } });
if (confirm.status !== 200) fail("confirmar a sonda", confirm);
const recover = await call("/recover", { method: "POST", body: { email } });
if (recover.status !== 200) fail("recuperação (envio do e-mail de recuperação)", recover);
console.log("recuperacao=ok  (confira a caixa de entrada e o spam: devem chegar 2 e-mails)");
