/**
 * Consultas de dados (PostgREST) que não respondem viram erro em vez de carregamento eterno: as páginas
 * já tratam `error` com estados "indisponível". A autenticação (/auth/v1) fica de fora de propósito:
 * um timeout ali pareceria sessão inválida e deslogaria a pessoa por lentidão do provedor.
 *
 * O estouro vira uma resposta 504 (e não uma exceção): o postgrest-js repete GET/HEAD em erro de rede,
 * o que multiplicaria a espera por 4; 504 não é repetido.
 */
export const DATA_FETCH_TIMEOUT_MS = 15_000;

export function fetchWithDataTimeout(timeoutMs = DATA_FETCH_TIMEOUT_MS, base: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!new URL(url, "http://local.invalid").pathname.startsWith("/rest/v1/")) return base(input, init);
    const timeout = AbortSignal.timeout(timeoutMs);
    try {
      return await base(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout });
    } catch (error) {
      if (timeout.aborted && !init?.signal?.aborted) {
        return new Response(JSON.stringify({ message: "A consulta demorou demais para responder." }), { status: 504, headers: { "content-type": "application/json" } });
      }
      throw error;
    }
  };
}
