import { createClient } from "@supabase/supabase-js";

const url = process.env.API_URL;
const key = process.env.SERVICE_ROLE_KEY;
const password = process.env.E2E_PASSWORD;
const anonKey = process.env.ANON_KEY;
if (!url || new URL(url).origin !== "http://127.0.0.1:54321"
  || !key || !anonKey || !password) {
  throw new Error("Disposable local Auth is required");
}
const admin = createClient(url, key, { auth: { persistSession: false } });
for (const [name, email] of [
  ["MANAGER_A_ID", "manager-alpha@koinon.invalid"],
  ["MANAGER_B_ID", "manager-beta@koinon.invalid"],
  ["COLLABORATOR_ID", "colleague-alpha@koinon.invalid"],
  ["PLATFORM_ADMIN_ID", "admin@koinon.invalid"],
  ["MEMBER_A_ID", "member-alpha@koinon.invalid"],
  ["MEMBER_B_ID", "member-beta@koinon.invalid"],
]) {
  const { data, error } = await admin.auth.admin.createUser({
    email, password, email_confirm: true,
  });
  if (error || !data.user) throw new Error(`Failed to create synthetic ${name}`);
  process.stdout.write(`${name}=${data.user.id}\n`);
}
const client = createClient(url, anonKey, { auth: { persistSession: false } });
const { data, error } = await client.auth.signInWithPassword({
  email: "manager-alpha@koinon.invalid", password,
});
if (error || !data.session) throw new Error("Synthetic Auth sign-in failed");
const header = JSON.parse(Buffer.from(data.session.access_token.split(".")[0], "base64url"));
process.stderr.write(`AUTH_JWT_ALG=${header.alg}\n`);
