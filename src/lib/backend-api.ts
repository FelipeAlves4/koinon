import "server-only";

export type BackendStatus = {
  service: string;
  status: string;
  environment: string;
};

export type MonthlyVisitors = {
  organization_id: string;
  month_start: string;
  visitors: number;
};

export type AiAnswer = { answer: string; provider: string; model: string };

export async function getAiAnswer(organizationId: string, accessToken: string,
  message: string, history: { role: string; content: string }[], requestId: string): Promise<
  { ok: true; data: AiAnswer } | { ok: false; status: number }
> {
  const baseUrl = backendBaseUrl();
  if (!baseUrl) return { ok: false, status: 503 };
  try {
    const response = await fetch(new URL(`/api/v1/connect/organizations/${organizationId}/ai`, baseUrl), {
      method: "POST", cache: "no-store",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json",
        "X-Request-ID": requestId },
      body: JSON.stringify({ message, history }), signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) return { ok: false, status: response.status };
    const body: unknown = await response.json();
    if (!body || typeof body !== "object") return { ok: false, status: 503 };
    const value = body as Record<string, unknown>;
    if (typeof value.answer !== "string" || typeof value.provider !== "string" ||
        typeof value.model !== "string" || !value.answer.trim() || value.answer.length > 2000)
      return { ok: false, status: 503 };
    return { ok: true, data: value as AiAnswer };
  } catch (error) {
    return { ok: false, status: error instanceof Error && error.name === "TimeoutError" ? 504 : 503 };
  }
}

type BackendResult =
  | { ok: true; status: BackendStatus; requestId: string }
  | { ok: false; requestId: string };

export function backendBaseUrl() {
  const configured = process.env.BACKEND_API_BASE_URL;
  if (!configured) return null;
  try {
    const url = new URL(configured);
    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

export async function getBackendStatus(requestId: string): Promise<BackendResult> {
  const baseUrl = backendBaseUrl();
  if (!baseUrl) return { ok: false, requestId };
  const url = new URL("/api/v1/status", baseUrl);
  try {
    const response = await fetch(url, {
      cache: "no-store",
      headers: { "X-Request-ID": requestId, "X-Correlation-ID": requestId },
      signal: AbortSignal.timeout(2_000),
    });
    if (!response.ok) return { ok: false, requestId };
    const body: unknown = await response.json();
    if (!isBackendStatus(body)) return { ok: false, requestId };
    return { ok: true, status: body, requestId: response.headers.get("x-request-id") ?? requestId };
  } catch {
    return { ok: false, requestId };
  }
}

export async function getMonthlyVisitors(
  organizationId: string,
  accessToken: string,
  requestId: string,
): Promise<{ ok: true; data: MonthlyVisitors; requestId: string } | { ok: false; status: number; requestId: string }> {
  const baseUrl = backendBaseUrl();
  if (!baseUrl) return { ok: false, status: 503, requestId };
  const url = new URL(`/api/v1/connect/organizations/${organizationId}/visitors/month`, baseUrl);
  try {
    const response = await fetch(url, {
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "X-Request-ID": requestId,
        "X-Correlation-ID": requestId,
      },
      signal: AbortSignal.timeout(5_000),
    });
    const resultRequestId = response.headers.get("x-request-id") ?? requestId;
    if (!response.ok) return { ok: false, status: response.status, requestId: resultRequestId };
    const body: unknown = await response.json();
    if (!isMonthlyVisitors(body)) return { ok: false, status: 503, requestId: resultRequestId };
    return { ok: true, data: body, requestId: resultRequestId };
  } catch {
    return { ok: false, status: 503, requestId };
  }
}

function isBackendStatus(value: unknown): value is BackendStatus {
  if (!value || typeof value !== "object") return false;
  const status = value as Record<string, unknown>;
  return ["service", "status", "environment"].every((field) => typeof status[field] === "string");
}

function isMonthlyVisitors(value: unknown): value is MonthlyVisitors {
  if (!value || typeof value !== "object") return false;
  const result = value as Record<string, unknown>;
  return typeof result.organization_id === "string" && typeof result.month_start === "string" &&
    typeof result.visitors === "number" && Number.isInteger(result.visitors) && result.visitors >= 0;
}
