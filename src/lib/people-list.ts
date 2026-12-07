import type { AreaContext } from "@/lib/area-data";

export const PEOPLE_PAGE_SIZE = 10;
export type PeopleSort = "recent" | "name-asc" | "name-desc";
export type PeopleStatus = "all" | "membro" | "visitante" | "arquivado";
export type PeopleFilters = { q: string; status: PeopleStatus; congregation: string; sort: PeopleSort; page: number };
export type PeopleSearchParams = { q?: string | string[]; status?: string | string[]; congregation?: string | string[]; sort?: string | string[]; page?: string | string[] };

const first = (value: string | string[] | undefined) => typeof value === "string" ? value : "";

export function parsePeopleFilters(params: PeopleSearchParams, allowedCongregations: string[]): PeopleFilters {
  const q = first(params.q).trim().replace(/\s+/g, " ").slice(0, 80);
  const statusValue = first(params.status);
  const sortValue = first(params.sort);
  const congregationValue = first(params.congregation);
  const pageValue = first(params.page);
  const page = /^\d{1,6}$/.test(pageValue) ? Math.max(1, Number(pageValue)) : 1;
  return {
    q,
    status: statusValue === "membro" || statusValue === "visitante" || statusValue === "arquivado" ? statusValue : "all",
    congregation: allowedCongregations.includes(congregationValue) ? congregationValue : "all",
    sort: sortValue === "name-asc" || sortValue === "name-desc" ? sortValue : "recent",
    page,
  };
}

export function peopleListUrl(organizationId: string, filters: PeopleFilters, page = filters.page): string {
  const query = new URLSearchParams({ org: organizationId });
  if (filters.q) query.set("q", filters.q);
  if (filters.status !== "all") query.set("status", filters.status);
  if (filters.congregation !== "all") query.set("congregation", filters.congregation);
  if (filters.sort !== "recent") query.set("sort", filters.sort);
  if (page > 1) query.set("page", String(page));
  return `/area/pessoas?${query}`;
}

export function canManagePeople(context: AreaContext): boolean {
  return context.memberships.some(membership => membership.organization_id === context.organization.id && membership.active && membership.role === "gestor");
}
