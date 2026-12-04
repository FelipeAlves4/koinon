import { getMonthlyVisitors } from "@/lib/backend-api";
import { createClient } from "@/lib/supabase/server";
import { connection } from "next/server";

export const dynamic = "force-dynamic";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(
  request: Request,
  context: { params: Promise<{ organizationId: string }> },
) {
  await connection();
  if (process.env.KOINON_VISITORS_READ_ENABLED !== "true") {
    return Response.json({ error: "not_found" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  const { organizationId } = await context.params;
  if (!uuid.test(organizationId)) {
    return Response.json({ error: "not_found" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const supabase = await createClient();
  const [{ data: userData, error: userError }, { data: sessionData, error: sessionError }] = await Promise.all([
    supabase.auth.getUser(),
    supabase.auth.getSession(),
  ]);
  const token = sessionData.session?.access_token;
  if (userError || !userData.user || userData.user.is_anonymous || sessionError || !token) {
    return Response.json({ error: "unauthenticated" }, { status: 401, headers: responseHeaders(requestId) });
  }
  const result = await getMonthlyVisitors(organizationId, token, requestId);
  if (!result.ok) {
    const status = result.status === 401 || result.status === 403 ? result.status : 503;
    const error = status === 503 ? "dependency_unavailable" : status === 401 ? "unauthenticated" : "forbidden";
    return Response.json({ error }, { status, headers: responseHeaders(result.requestId) });
  }
  return Response.json(result.data, { headers: responseHeaders(result.requestId) });
}

function responseHeaders(requestId: string) {
  return { "Cache-Control": "no-store", "X-Request-ID": requestId };
}
