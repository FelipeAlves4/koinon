// Backend Supabase SINTÉTICO para auditoria visual das telas autenticadas (gestor, membro, administrador).
// Só dados fictícios, só loopback. Não prova RLS nem autorização: imita o bastante para renderizar.
// Uso: node scripts/ux/audit-backend.mjs   (HTTPS autoassinado em https://localhost:54329)
import https from "node:https";
import http from "node:http";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PORT = Number(process.env.FAKE_PORT ?? 54329);
const dir = mkdtempSync(join(tmpdir(), "audit-sb-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", join(dir, "k.pem"), "-out", join(dir, "c.pem"), "-days", "2", "-subj", "/CN=localhost"], { stdio: "ignore" });

const id = (n) => `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;
export const USERS = { gestor: id(901), membro: id(902), admin: id(903) };
const ORG = id(1), ORG2 = id(2);
const now = Date.now(), day = 86_400_000;
const iso = (d) => new Date(now + d * day).toISOString();
const date = (d) => iso(d).slice(0, 10);

const congregations = ["Sede", "Congregação Jardim das Oliveiras", "Vila Nova"].map((name, i) => ({ id: id(10 + i), organization_id: ORG, name, active: true }));
const names = ["Ana Beatriz de Albuquerque Figueiredo", "Carlos Eduardo Lima", "Débora Santos", "Elias Moreira", "Fernanda Rocha", "Gustavo Henrique Nascimento", "Helena Prado", "Isaac Ferreira", "Joana d'Arc Silva", "Lucas Martins", "Mariana Costa", "Natanael Oliveira", "Priscila Ramos", "Rafael Souza", "Sara Monteiro", "Tiago Barbosa", "Vitória Cardoso", "Wesley Almeida"];
const people = names.map((name, i) => {
  const c = congregations[i % 3];
  return { id: id(100 + i), organization_id: ORG, name, status: i % 4 === 0 ? "visitante" : "membro", congregation_id: c.id, congregations: { name: c.name }, phone: "+55 11 90000-0000", email: `pessoa${i}@exemplo.invalid`, created_at: iso(-i * 3), updated_at: iso(-i) };
});
const stages = ["contato-pendente", "primeiro-contato", "visita", "integracao", "discipulado", "integrado"];
const snapshot = { name: "Boas-vindas ao visitante", description: "Do primeiro culto à integração", steps: [["s1", "Enviar mensagem de boas-vindas"], ["s2", "Ligar para agendar uma visita"], ["s3", "Apresentar um pequeno grupo"], ["s4", "Convidar para o curso de integração"]].map(([sid, title], i) => ({ id: sid, title, description: "Passo sintético da jornada.", dueInDays: 3 + i * 4, assigneeId: null })) };
const journeys = people.slice(0, 9).map((p, i) => ({ id: id(200 + i), organization_id: ORG, person_id: p.id, stage: stages[i % 6], due_date: date(i - 3), assigned_user_id: i % 3 === 0 ? USERS.gestor : null, last_interaction_at: iso(-i), definition_version_id: null, definition_id: null, current_step_id: null, completed_at: null, cancelled_at: null, people: p, care_journey_versions: null, updated_at: iso(-i), started_at: iso(-10) }))
  .concat(people.slice(9, 14).map((p, i) => ({ id: id(220 + i), organization_id: ORG, person_id: p.id, stage: null, due_date: date(i - 1), assigned_user_id: i % 2 ? USERS.gestor : null, definition_version_id: id(301), definition_id: id(300), current_step_id: `s${(i % 4) + 1}`, completed_at: null, cancelled_at: null, people: p, care_journey_versions: { version_number: 1, snapshot }, started_at: iso(-8), updated_at: iso(-i) })));
const careTasks = people.slice(0, 10).map((p, i) => ({ id: id(400 + i), organization_id: ORG, person_id: p.id, journey_id: null, title: ["Ligar para saber como foi a primeira visita", "Agendar visita", "Orar pela família", "Entregar material de integração", "Convidar para o encontro de jovens"][i % 5], priority: ["alta", "media", "baixa"][i % 3], status: i > 7 ? "concluida" : "pendente", due_date: date(i - 3), assigned_user_id: i % 2 ? USERS.gestor : null, created_at: iso(-i), updated_at: iso(-i) }));
const announcements = [["Culto de oração nesta quarta", true], ["Inscrições abertas para o retiro de famílias de 2027", false], ["Mutirão solidário no sábado", false]].map(([title, featured], i) => ({ id: id(500 + i), organization_id: ORG, title, featured, status: "published", body: "Texto sintético de aviso para revisar a leitura no celular. Traga um acompanhante e confirme presença com a equipe de recepção.", published_at: iso(-i), created_at: iso(-i), updated_at: iso(-i), audience_type: "all" }));
const orgs = [
  { id: ORG, name: "Igreja Comunidade Esperança Viva de Teste", trading_name: "Esperança Viva", responsible_name: "Responsável Sintético", contact_email: "contato@exemplo.invalid", contact_phone: "+55 11 90000-0000", city: "São Paulo", state: "SP", plan_code: "essencial", status: "active", created_at: iso(-90) },
  { id: ORG2, name: "Comunidade Beta de Teste", trading_name: "Beta", responsible_name: "Outra Pessoa", contact_email: "beta@exemplo.invalid", contact_phone: null, city: "Campinas", state: "SP", plan_code: "essencial", status: "pending", created_at: iso(-5) },
];

const tables = (uid) => ({
  organizations: orgs,
  // MULTI=1 dá ao gestor um segundo vínculo, para conferir a troca de igreja.
  organization_memberships: uid === USERS.gestor ? [{ organization_id: ORG, user_id: uid, role: "gestor", active: true }, ...(process.env.MULTI ? [{ organization_id: ORG2, user_id: uid, role: "colaborador", active: true }] : [])] : [],
  platform_administrators: uid === USERS.admin ? [{ user_id: uid, active: true }] : [],
  platform_audit_log: [{ id: id(700), action: "organization_created", created_at: iso(-2), organization_id: ORG2, details: {} }],
  congregations,
  people,
  journeys,
  care_tasks: careTasks,
  visits: [{ id: id(600), organization_id: ORG, person_id: people[0].id, visited_at: iso(-6), congregation_id: congregations[0].id, congregations: { name: "Sede" } }],
  communication_preferences: [{ organization_id: ORG, person_id: people[0].id, purpose: "acolhimento", allowed: true, recorded_at: iso(-6) }],
  people_audit_log: [{ id: id(610), organization_id: ORG, person_id: people[0].id, action: "person_created", created_at: iso(-6) }],
  care_journey_history: [],
  care_journey_definitions: [{ id: id(300), organization_id: ORG, name: snapshot.name, description: snapshot.description, draft_steps: snapshot.steps, revision: 1, current_version_id: id(301), archived_at: null, updated_at: iso(-4) }],
  care_journey_versions: [{ id: id(301), organization_id: ORG, version_number: 1, snapshot }],
  communication_templates: [["Boas-vindas", "acolhimento"], ["Convite para evento", "eventos"]].map(([name, purpose], i) => ({ id: id(800 + i), organization_id: ORG, name, purpose, body: "Olá, {{nome}}! Foi muito bom ter você com a gente.", active: true, updated_at: iso(-i) })),
  community_announcements: announcements,
  community_announcement_audience: [],
  member_invites: [{ id: id(850), organization_id: ORG, slug: "convite-sintetico", expires_at: iso(6), revoked_at: null, created_at: iso(-1) }],
  member_access_requests: [{ id: id(860), organization_id: ORG, identity_id: id(861), requested_name: "Solicitante de Teste com Nome Comprido", status: "pending", created_at: iso(-1) }],
  member_access: [{ organization_id: ORG, identity_id: id(870), person_id: people[1].id, revoked_at: null }],
  member_tour_progress: [{ status: "completed", step: 9 }],
});

const rpcs = {
  my_member_churches: (uid) => (uid === USERS.membro ? [{ organization_id: ORG, organization_name: orgs[0].name, person_name: "Mariana Costa" }] : []),
  community_unread_notification_count: () => 2,
  list_community_notifications: () => announcements.map((a, i) => ({ id: a.id, announcement_id: a.id, title: a.title, created_at: a.created_at, available: true, is_read: i > 0 })),
  list_signup_assignees: () => [{ user_id: USERS.gestor, label: "gestor@exemplo.invalid" }],
  legal_pending_documents: () => [],
  list_whatsapp_campaigns: () => [],
  list_whatsapp_campaign_drafts: () => [],
  save_whatsapp_campaign_draft: () => id(990),
  review_whatsapp_campaign_draft: () => ({ eligible: 1, purpose: "comunicados", excluded: {}, sample: "Olá Carlos, até domingo." }),
  community_announcement_read_count: () => 7,
};

const get = (row, path) => path.split(".").reduce((v, k) => v?.[k], row);
function matches(row, key, raw) {
  const value = get(row, key);
  if (value === undefined) return true; // coluna que a fixture não modela: não filtra
  let negate = false, expr = raw;
  if (expr.startsWith("not.")) { negate = true; expr = expr.slice(4); }
  const [op, ...rest] = expr.split("."), arg = rest.join(".");
  const ok = op === "eq" ? String(value) === arg
    : op === "neq" ? String(value) !== arg
    : op === "is" ? (arg === "null" ? value === null : String(value) === arg)
    : op === "in" ? arg.slice(1, -1).split(",").map((s) => s.replaceAll('"', "")).includes(String(value))
    : op === "lt" ? value !== null && String(value) < arg
    : op === "gt" ? value !== null && String(value) > arg
    : op === "ilike" ? String(value).toLowerCase().includes(arg.replace(/[%*\\]/g, "").toLowerCase())
    : true;
  return negate ? !ok : ok;
}

const uidOf = (req) => {
  try { return JSON.parse(Buffer.from(String(req.headers.authorization).split(".")[1], "base64url")).sub; } catch { return null; }
};
const send = (res, status, body, extra = {}) => { res.writeHead(status, { "content-type": "application/json", ...extra }); res.end(body === null ? "" : JSON.stringify(body)); };

https.createServer({ key: readFileSync(join(dir, "k.pem")), cert: readFileSync(join(dir, "c.pem")) }, (req, res) => {
  const url = new URL(req.url, "https://localhost"), uid = uidOf(req);
  if (url.pathname === "/auth/v1/user") return uid ? send(res, 200, { id: uid, aud: "authenticated", role: "authenticated", email: `${Object.entries(USERS).find(([, v]) => v === uid)?.[0] ?? "x"}@exemplo.invalid`, app_metadata: {}, user_metadata: {}, created_at: iso(-30) }) : send(res, 401, {});
  if (url.pathname.startsWith("/rest/v1/rpc/")) return send(res, 200, rpcs[url.pathname.split("/").pop()]?.(uid) ?? []);
  if (!url.pathname.startsWith("/rest/v1/")) return send(res, 404, {});
  if (req.method !== "GET" && req.method !== "HEAD") return send(res, 403, { message: "backend sintético: somente leitura" });
  let rows = [...(tables(uid)[url.pathname.split("/").pop()] ?? [])];
  // histórico de jornadas: "or=(completed_at.not.is.null,cancelled_at.not.is.null)"
  if (url.searchParams.get("or")?.includes("completed_at.not.is.null")) rows = rows.filter((row) => row.completed_at || row.cancelled_at);
  for (const [key, raw] of url.searchParams) {
    if (["select", "order", "limit", "offset", "or", "and"].includes(key)) continue;
    rows = rows.filter((row) => matches(row, key, raw));
  }
  const total = rows.length;
  const offset = Number(url.searchParams.get("offset") ?? 0), limit = Number(url.searchParams.get("limit") ?? 1000);
  rows = rows.slice(offset, offset + limit);
  const range = { "content-range": `${rows.length ? `${offset}-${offset + rows.length - 1}` : "*"}/${total}` };
  if (req.method === "HEAD") { res.writeHead(200, range); return res.end(); }
  if (String(req.headers.accept).includes("vnd.pgrst.object")) return rows.length === 1 ? send(res, 200, rows[0]) : send(res, 406, { code: "PGRST116", details: "0 rows", message: "no rows" });
  send(res, 200, rows, range);
}).listen(PORT, "127.0.0.1", () => console.log(`backend sintético em https://localhost:${PORT}`));

// API Flask sintética (Central de Comunicação): listas vazias, somente leitura.
http.createServer((req, res) => send(res, req.method === "GET" ? 200 : 403, req.method === "GET" ? { items: [] } : { error: "forbidden" })).listen(Number(process.env.FAKE_API_PORT ?? 54330), "127.0.0.1");
