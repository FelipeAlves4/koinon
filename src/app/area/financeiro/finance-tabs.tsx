"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

const pages = [["", "Resumo"], ["/lancamentos", "Lançamentos"], ["/categorias", "Categorias"]];
const adminPages = [["/configuracoes", "Contribuições e Pix"], ["/acessos", "Acessos"]];

function TabLabel({ children }: { children: string }) {
  const { pending } = useLinkStatus();
  return <span data-pending={pending || undefined}>{children}</span>;
}

export function FinanceTabs({ roles, organizations }: { roles: Record<string, string>; organizations: string[] }) {
  const pathname = usePathname(), requested = useSearchParams().get("org");
  const org = requested && organizations.includes(requested) ? requested : organizations[0];
  const role = org ? roles[org] : undefined;
  if (!role) return null;
  const items = role === "administrador_financeiro" ? [...pages, ...adminPages] : pages;
  return <nav className="finance-tabs" aria-label="Seções financeiras" tabIndex={0}>{items.map(([path, label]) =>
    <Link key={path} href={`/area/financeiro${path}?org=${encodeURIComponent(org)}`}
      aria-current={pathname === `/area/financeiro${path}` ? "page" : undefined}><TabLabel>{label}</TabLabel></Link>)}</nav>;
}
