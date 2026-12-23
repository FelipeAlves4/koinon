import "server-only";
import { getPilotSession } from "@/lib/pilot-auth";

/** Atalho de resposta clara; a regra que vale é a do banco. */
export async function assertManager(organizationId: string) {
  const session = await getPilotSession();
  if (session.state !== "active" || !session.memberships.some(item => item.organization_id === organizationId && item.role === "gestor" && item.active)) throw new Error("Sua conta não pode alterar pessoas nesta organização.");
}
