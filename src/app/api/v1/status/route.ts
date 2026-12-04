import { getBackendStatus } from "@/lib/backend-api";
import { connection } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  // Keep private infrastructure configuration evaluated at request time.
  await connection();
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const result = await getBackendStatus(requestId);
  const headers = {
    "Cache-Control": "no-store",
    "X-Request-ID": result.requestId,
  };
  if (!result.ok) {
    return Response.json({ service: "koinon-bff", status: "unavailable" }, { status: 503, headers });
  }
  return Response.json(result.status, { headers });
}
