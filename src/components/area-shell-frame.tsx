"use client";

import { Fragment } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { AreaShellClient } from "@/components/area-shell-client";
import type { ShellContext } from "@/lib/area-data";
import { resolveShellState } from "@/lib/area-shell-state";

/** Moldura do espaço de trabalho, montada uma vez no layout: igreja e módulo vêm do endereço atual. */
export function AreaShellFrame({ context, children }: { context: ShellContext; children: React.ReactNode }) {
  const pathname = usePathname(), search = useSearchParams();
  const { module, organization, canManage } = resolveShellState(pathname, search.get("org"), context.memberships, context.organizations);
  return <AreaShellClient locationKey={`${pathname}?${search.toString()}`} module={module} organization={organization} organizations={context.organizations}
    userEmail={context.userEmail} canAdminister={context.canAdminister} canManage={canManage} canManageMembers={canManage}
    connectEnabled={context.connectEnabled} canLinkAccount={context.canLinkAccount}>
    {/* Trocar de igreja remonta o conteúdo: nenhum estado de tela passa de uma igreja para outra. */}
    <Fragment key={organization.id}>{children}</Fragment>
  </AreaShellClient>;
}
