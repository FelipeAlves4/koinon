export type Role = "gestor" | "lider" | "colaborador";
export type Membership = { organization_id: string; role: Role; active: boolean };

export function validMemberships(rows: unknown): Membership[] {
  if (!Array.isArray(rows)) return [];
  return rows.filter((row): row is Membership => {
    if (!row || typeof row !== "object") return false;
    const membership = row as Record<string, unknown>;
    return membership.active === true && typeof membership.organization_id === "string" &&
      (membership.role === "gestor" || membership.role === "lider" || membership.role === "colaborador");
  });
}

export function canAccessOrganization(memberships: Membership[], organizationId: string, roles: Role[] = ["gestor", "lider", "colaborador"]) {
  return memberships.some((membership) => membership.active && membership.organization_id === organizationId && roles.includes(membership.role));
}
