/** Data de hoje no fuso das igrejas; `toISOString` viraria o dia às 21h. */
export function todayInBrazil(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(now);
}
