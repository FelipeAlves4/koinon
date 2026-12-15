import type { ActivityItem, Channel, ChannelMessage, Page, Pairing, Purpose, Recipient, Summary, Template } from "@/domain/whatsapp-center";

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string };

/** Browser-side client of the BFF. The organization is only a path segment the server re-checks. */
export function createCenterApi(organizationId: string, fetcher: typeof fetch = (...args) => fetch(...args)) {
  const base = `/api/v1/communication/organizations/${organizationId}/channels`;
  async function call<T>(path: string, init: RequestInit = {}, signal?: AbortSignal): Promise<ApiResult<T>> {
    try {
      const response = await fetcher(`${base}${path}`, {
        ...init, cache: "no-store", signal, credentials: "same-origin",
        headers: { ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers },
      });
      const body = await response.json().catch(() => null) as Record<string, unknown> | null;
      if (!response.ok) return { ok: false, status: response.status, error: typeof body?.error === "string" ? body.error : "unknown" };
      return { ok: true, data: body as T };
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return { ok: false, status: 0, error: "aborted" };
      return { ok: false, status: 0, error: "network" };
    }
  }
  const post = <T,>(path: string, body?: unknown, headers?: Record<string, string>, signal?: AbortSignal) =>
    call<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body), headers }, signal);
  const query = (params: Record<string, string | number | null | undefined>) => {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) if (value !== null && value !== undefined && value !== "") search.set(key, String(value));
    const text = search.toString();
    return text ? `?${text}` : "";
  };
  return {
    list: (signal?: AbortSignal) => call<{ items: Channel[] }>("", {}, signal),
    providers: (signal?: AbortSignal) => call<{ items: { provider: "mock" | "cloud" | "evolution" }[] }>("/providers", {}, signal),
    create: (provider: "mock" | "cloud" | "evolution") => post<Channel>("", { provider }),
    get: (id: string, signal?: AbortSignal) => call<Channel>(`/${id}`, {}, signal),
    refresh: (id: string, signal?: AbortSignal) => post<Channel>(`/${id}/refresh`, undefined, undefined, signal),
    pause: (id: string, paused: boolean) => post<Channel>(`/${id}/pause`, { paused }),
    pairing: (id: string, signal?: AbortSignal) => post<Pairing>(`/${id}/pairing`, undefined, undefined, signal),
    disconnect: (id: string) => post<Channel>(`/${id}/disconnect`),
    messages: (id: string, cursor?: string | null, signal?: AbortSignal) =>
      call<Page<ChannelMessage>>(`/${id}/messages${query({ limit: 20, cursor })}`, {}, signal),
    events: (id: string, cursor?: string | null, type?: string | null, limit = 20, signal?: AbortSignal) =>
      call<Page<ActivityItem>>(`/${id}/events${query({ limit, cursor, type })}`, {}, signal),
    summary: (id: string, signal?: AbortSignal) => call<Summary>(`/${id}/summary`, {}, signal),
    recipients: (purpose: Purpose, search: string) => call<{ items: Recipient[] }>(`/recipients${query({ purpose, q: search })}`),
    send: (id: string, key: string, body: { personId: string; text: string; purpose: Purpose }) =>
      post<{ id: string; state: string; created: boolean; failure?: string | null }>(`/${id}/messages`, body, { "Idempotency-Key": key }),
    templates: (signal?: AbortSignal) => call<{ items: Template[] }>("/templates", {}, signal),
    sendTemplate: (id: string, key: string, body: { personId: string; templateId: string; texts?: Record<string, string> }) =>
      post<{ id: string; state: string; created: boolean; failure?: string | null }>(`/${id}/template-messages`, body, { "Idempotency-Key": key }),
    simulate: (id: string, body: { kind: string; messageId?: string }) =>
      post<{ outcome: string }>(`/${id}/simulate`, body),
  };
}
export type CenterApi = ReturnType<typeof createCenterApi>;

export const errorText: Record<string, string> = {
  unauthenticated: "Sua sessão expirou. Entre novamente.",
  forbidden: "Você não tem permissão para esta ação.",
  not_found: "Recurso não encontrado.",
  module_unavailable: "A Central de Comunicação não está disponível neste ambiente.",
  channel_exists: "Já existe uma conexão ativa. Desconecte-a antes de criar outra.",
  idempotency_conflict: "Este envio já foi feito com outro conteúdo. Revise e tente de novo.",
  recipient_not_authorized: "Esta pessoa não pode receber mensagens agora (consentimento, finalidade ou telefone).",
  channel_not_connected: "A conexão não está ativa. Conecte antes de enviar.",
  provider_mismatch: "Esta conexão pertence a outro provedor e não pode ser usada agora.",
  outside_window: "Esta pessoa não escreveu nas últimas 24 horas: texto livre não é permitido. Use um modelo aprovado.",
  template_not_available: "Modelo indisponível: ele precisa estar aprovado e os campos preenchidos.",
  templates_unavailable: "Esta conexão não envia modelos aprovados.",
  not_awaiting_pairing: "A conexão não está aguardando pareamento.",
  rate_limited: "Muitas tentativas. Aguarde um instante e tente de novo.",
  sending_paused: "Os envios deste canal estão pausados pelo gestor.",
  invalid_request: "Revise os dados informados.",
  timeout: "O envio demorou demais. O estado será conferido no histórico; não envie de novo antes de verificar.",
  network: "Sem conexão com o servidor. Tente novamente.",
  dependency_unavailable: "Serviço indisponível no momento. Tente novamente em instantes.",
};
export const messageFor = (error: string) => errorText[error] ?? "Não foi possível concluir. Tente novamente.";
/** Failures where the request may have reached the server: the same idempotency key must be reused. */
export const isTransportFailure = (status: number, error: string) =>
  error === "network" || error === "timeout" || status === 0 || status === 503 || status === 504;
