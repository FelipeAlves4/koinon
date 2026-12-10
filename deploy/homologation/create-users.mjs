// Cria as 4 contas SINTÉTICAS na API de administração do Auth de homologação (rede interna, sem dependências).
// Equivale a supabase/tests/auth_e2e_users.mjs, que só aceita o stack do CLI em http://127.0.0.1:54321.
// Saída (stdout): MANAGER_A_ID=..., MANAGER_B_ID=..., COLLABORATOR_ID=..., PLATFORM_ADMIN_ID=...
const base = process.env.AUTH_URL;
const service = process.env.HML_SERVICE_KEY;
const anon = process.env.HML_ANON_KEY;
const password = process.env.HML_E2E_PASSWORD;
if (!base || new URL(base).hostname !== "auth" || !service || !anon || !password) {
  throw new Error("Use somente a rede interna do koinon-hml (AUTH_URL=http://auth:9999).");
}
const accounts = [
  ["MANAGER_A_ID", "manager-alpha@koinon.invalid"],
  ["MANAGER_B_ID", "manager-beta@koinon.invalid"],
  ["COLLABORATOR_ID", "colleague-alpha@koinon.invalid"],
  ["PLATFORM_ADMIN_ID", "admin@koinon.invalid"],
];
for (const [name, email] of accounts) {
  const response = await fetch(`${base}/admin/users`, {
    method: "POST",
    headers: { authorization: `Bearer ${service}`, "content-type": "application/json" },
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || !body.id) throw new Error(`Falha ao criar ${name} (HTTP ${response.status})`);
  process.stdout.write(`${name}=${body.id}\n`);
}
const login = await fetch(`${base}/token?grant_type=password`, {
  method: "POST",
  headers: { apikey: anon, "content-type": "application/json" },
  body: JSON.stringify({ email: accounts[0][1], password }),
});
const session = await login.json().catch(() => ({}));
if (!login.ok || !session.access_token) throw new Error(`Login sintético falhou (HTTP ${login.status})`);
const header = JSON.parse(Buffer.from(session.access_token.split(".")[0], "base64url").toString());
process.stderr.write(`AUTH_JWT_ALG=${header.alg}\n`);
if (header.alg !== "ES256") throw new Error("O Flask exige tokens ES256 e o Auth emitiu outro algoritmo.");
