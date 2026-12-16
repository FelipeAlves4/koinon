/** Identidade visual local: iniciais derivadas do nome já autorizado, sem buscar imagens. */
export function PersonAvatar({ name, status, large = false }: { name: string; status: "membro" | "visitante" | "arquivado"; large?: boolean }) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = Array.from(words[0] ?? "")[0] ?? "";
  const last = words.length > 1 ? Array.from(words[words.length - 1])[0] ?? "" : "";
  return <span aria-hidden="true" className={`people-v2-avatar people-v2-avatar-${status}${large ? " people-v2-avatar-large" : ""}`}>{(first + last).toLocaleUpperCase("pt-BR") || "?"}</span>;
}
