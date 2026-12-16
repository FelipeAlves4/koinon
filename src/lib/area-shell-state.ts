import type { Membership } from "@/lib/auth-policy";

/**
 * O que a moldura persistente mostra para um endereço. Só escolhe entre os vínculos recebidos do
 * servidor e segue a mesma regra das páginas (getAreaContext): igreja pedida sem vínculo cai na
 * primeira. É apresentação; quem autoriza são as páginas e o RLS.
 */
export function resolveShellState(pathname: string, requested: string | null, memberships: Membership[], organizations: { id: string; name: string }[]) {
  const ids = memberships.map(membership => membership.organization_id);
  const id = requested && ids.includes(requested) ? requested : ids[0];
  return {
    module: pathname.split("/")[2] || "visao-geral",
    organization: organizations.find(item => item.id === id) ?? { id, name: "Organização autorizada" },
    canManage: memberships.some(membership => membership.organization_id === id && membership.active && membership.role === "gestor"),
  };
}
