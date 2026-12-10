// SOMENTE CI: diagnóstico executado DENTRO do contêiner web. Reproduz o caminho do app com o SDK oficial (@supabase/supabase-js):
// login, leitura de organization_memberships e de people com o token do gestor. Nunca imprime tokens.
const { createClient } = await import("@supabase/supabase-js");
const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
const { data: login, error: loginError } = await client.auth.signInWithPassword({ email: "manager-alpha@koinon.invalid", password: process.env.E2E_PASSWORD });
console.log("login:", loginError ? `ERRO ${loginError.message}` : "ok", "| user.id presente:", Boolean(login?.user?.id));
const memberships = await client.from("organization_memberships").select("organization_id, role, active").eq("user_id", login.user.id).eq("active", true);
console.log("organization_memberships:", memberships.error ? `ERRO ${memberships.error.message}` : `${memberships.data.length} linha(s)`, JSON.stringify(memberships.data?.map((m) => m.role)));
const people = await client.from("people").select("id", { count: "exact", head: true });
console.log("people (head count):", people.error ? `ERRO ${people.error.message}` : people.count);
const user = await client.auth.getUser();
console.log("getUser:", user.error ? `ERRO ${user.error.message}` : "ok");
