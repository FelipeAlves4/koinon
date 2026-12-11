/** Módulos que exigem vínculo de gestor (as páginas e o banco recusam os demais papéis; aqui só evitamos mostrar o que não abre). */
export const MANAGER_ONLY_MODULES = ["pessoas", "jornadas", "automacoes", "comunicacao", "conectividade"] as const;

export function moduleVisible(slug: string, canManage: boolean): boolean {
  return canManage || !(MANAGER_ONLY_MODULES as readonly string[]).includes(slug);
}

export function filterNavigation<T extends { slug: string }>(groups: { label: string; items: T[] }[], canManage: boolean) {
  return groups.map(group => ({ ...group, items: group.items.filter(item => moduleVisible(item.slug, canManage)) })).filter(group => group.items.length > 0);
}
