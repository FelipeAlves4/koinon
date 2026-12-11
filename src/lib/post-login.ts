/** Where a signed-in person lands. Only a convenience: authorization is decided on the server for every page. */
const SAFE_NEXT = /^\/(area|platform|comunidade)(\/[A-Za-z0-9/_-]*)?$|^\/convite\/[A-Za-z0-9_-]{22,43}$/;

export function resolvePostLoginPath({ isPlatformAdministrator, next }: { isPlatformAdministrator: boolean; next?: unknown }): string {
  const requested = typeof next === "string" && SAFE_NEXT.test(next) ? next : null;
  // A global administrator has no pastoral membership by design (assigning one is refused), so /area would
  // only show "access pending". A requested page is honored only inside the area the person can actually use.
  if (isPlatformAdministrator) return requested ?? "/platform";
  if (requested && !requested.startsWith("/platform")) return requested;
  return "/area";
}
