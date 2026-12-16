"use client";

import { usePathname } from "next/navigation";
import { AREA_LOADING_TITLES, AREA_LOADING_VARIANTS, AreaLoadingContent, AreaLoadingShell, type AreaLoadingVariant } from "@/components/area-loading";

/** Escolhe título e formato do esqueleto pela rota de destino; rota desconhecida cai em um formato neutro. */
export function resolveAreaLoading(pathname: string | null): { title: string; variant: AreaLoadingVariant } {
  const [, , segment, child] = (pathname ?? "").split("/");
  if (!segment) return { title: AREA_LOADING_TITLES["visao-geral"], variant: "dashboard" };
  const title = AREA_LOADING_TITLES[segment] ?? "Espaço de trabalho";
  // Ficha de pessoa, aviso aberto e editor de jornada são telas de detalhe, não a lista do módulo.
  if (child) return { title, variant: "detail" };
  return { title, variant: AREA_LOADING_VARIANTS[segment] ?? "cards" };
}

/** Espera da primeira entrada, antes de a moldura existir. */
export function AreaRouteLoading() {
  const { title, variant } = resolveAreaLoading(usePathname());
  return <AreaLoadingShell title={title} variant={variant} />;
}

/** Espera entre telas: a moldura continua montada, só o conteúdo vira esqueleto. */
export function AreaRouteContentLoading() {
  const { title, variant } = resolveAreaLoading(usePathname());
  return <AreaLoadingContent title={title} variant={variant} />;
}
