/** O Auth devolve 429 (over_email_send_rate_limit / over_request_rate_limit) quando já enviou e-mail demais para o endereço ou para o projeto. */
export function isAuthRateLimit(error: { status?: number; code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return error.status === 429 || /^over_.*rate_limit$/.test(error.code ?? "") || /rate limit/i.test(error.message ?? "");
}
