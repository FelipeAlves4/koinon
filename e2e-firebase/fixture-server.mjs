// MOCK of the Flask identity endpoints and of the Supabase REST/Auth surface that
// the pages use. Synthetic data only; nothing here validates a token.
import { createServer } from "node:http";

const port = Number(process.env.FIXTURE_PORT ?? 4700);
const ORG = "11111111-1111-4111-8111-111111111111";
const USER = "22222222-2222-4222-8222-222222222222";
const PENDING = "b3000000-0000-4000-8000-000000000001";

const claims = token => {
  try { return JSON.parse(Buffer.from(String(token).split(".")[1], "base64url").toString()); }
  catch { return {}; }
};
const persona = request => claims((request.headers.authorization ?? "").slice(7)).email ?? "";

const supabaseUser = { id: USER, aud: "authenticated", role: "authenticated", email: "gestor@example.invalid", app_metadata: {}, user_metadata: {}, is_anonymous: false, created_at: "2026-01-01T00:00:00Z" };

createServer((request, response) => {
  let raw = "";
  request.on("data", chunk => { raw += chunk; });
  request.on("end", () => {
    const url = new URL(request.url, "http://fixture");
    const body = raw ? JSON.parse(raw) : {};
    const send = (status, value, headers = {}) => {
      response.writeHead(status, { "Content-Type": "application/json", ...headers });
      response.end(JSON.stringify(value));
    };
    const path = url.pathname;

    if (path === "/health") return send(200, { ok: true });
    if (path.startsWith("/api/v1/identity/")) {
      const token = claims(body.firebase_id_token);
      const email = token.email ?? "";
      if (path.endsWith("/session/revoke")) return email.startsWith("offline") ? send(503, { error: "dependency_unavailable" }) : send(200, { status: "revoked" });
      if (path.endsWith("/session")) {
        if (email.startsWith("disabled")) return send(403, { error: "identity_inactive" });
        if (token.email_verified !== true) return send(403, { error: "email_not_verified" });
        return send(200, { status: "active" });
      }
      if (path.endsWith("/challenge")) return email.startsWith("conflict") ? send(409, { error: "identity_conflict" }) : send(201, { status: "confirmation_required", challenge_id: ORG, challenge: "x".repeat(43), expires_at: "2099-01-01" });
      if (path.endsWith("/confirm")) return send(200, { status: "linked" });
      if (path.endsWith("/unlink")) return send(200, { status: "unlinked" });
    }
    if (path === "/auth/v1/token") {
      if (body.password === "wrong-password") return send(400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" });
      const exp = Math.floor(Date.now() / 1000) + 3600;
      const access = `x.${Buffer.from(JSON.stringify({ exp, sub: USER, email: supabaseUser.email, role: "authenticated" })).toString("base64url")}.y`;
      return send(200, { access_token: access, token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: "synthetic-refresh", user: supabaseUser });
    }
    if (path === "/auth/v1/recover") return send(200, {});
    if (path === "/auth/v1/user") return send(200, supabaseUser);
    if (path === "/auth/v1/logout") return send(204, {});
    if (path.startsWith("/rest/v1/")) {
      const email = persona(request);
      const member = email.startsWith("gestor");
      if (path.endsWith("/rpc/current_identity_id")) return send(200, email.startsWith("pending") ? PENDING : USER);
      let rows = [];
      if (member && path.endsWith("/organization_memberships")) rows = [{ organization_id: ORG, role: "gestor", active: true, user_id: USER }];
      if (member && path.endsWith("/organizations")) rows = [{ id: ORG, name: "Igreja Sintética (mock)", status: "active" }];
      const single = String(request.headers.accept).includes("vnd.pgrst.object");
      return send(200, single ? rows[0] ?? null : rows, { "Content-Range": rows.length ? `0-${rows.length - 1}/${rows.length}` : "*/0" });
    }
    return send(404, { error: "not_found" });
  });
}).listen(port, "127.0.0.1");
