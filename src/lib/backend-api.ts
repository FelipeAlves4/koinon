import "server-only";

export type BackendStatus = {
  service: string;
  status: string;
  environment: string;
};

type BackendResult =
  | { ok: true; status: BackendStatus; requestId: string }
  | { ok: false; requestId: string };

function backendBaseUrl() {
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

function isBackendStatus(value: unknown): value is BackendStatus {
  if (!value || typeof value !== "object") return false;
  const status = value as Record<string, unknown>;
  return ["service", "status", "environment"].every((field) => typeof status[field] === "string");
}
