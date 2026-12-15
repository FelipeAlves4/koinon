const zone = "America/Sao_Paulo";

/** Saudação pelo horário de Brasília: 5h-11h59 bom dia, 12h-17h59 boa tarde, demais boa noite. */
export function greetingFor(now: Date = new Date()): "Bom dia" | "Boa tarde" | "Boa noite" {
  const hour = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: zone }).format(now));
  if (hour >= 5 && hour < 12) return "Bom dia";
  if (hour >= 12 && hour < 18) return "Boa tarde";
  return "Boa noite";
}

/** "Quarta-feira, 16 de dezembro" em Brasília. */
export function longDateFor(now: Date = new Date()): string {
  const text = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: zone }).format(now);
  return text.charAt(0).toUpperCase() + text.slice(1);
}
