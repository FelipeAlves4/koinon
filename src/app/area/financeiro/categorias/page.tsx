import { redirect } from "next/navigation";
import { getFinancePage, listFinanceCategories } from "@/lib/finance-server";
import { CategoriesView } from "../categories-view";
import { CategoryDialog } from "../category-dialog";
import { FinanceIntro, FinanceNotice } from "../finance-ui";

export const dynamic = "force-dynamic";
export default async function FinanceCategories({ searchParams }: { searchParams: Promise<{ org?: string; status?: string }> }) {
  const q = await searchParams, access = await getFinancePage(q.org);
  const org = access.organizationId;
  if (!access.role) redirect(`/area/financeiro?org=${org}`);
  const categories = await listFinanceCategories(org), canEdit = access.role !== "leitor_financeiro";
  return <>
    <FinanceIntro title="Categorias financeiras" description="Nomes que façam sentido para sua igreja. As arquivadas continuam no histórico.">
      {canEdit && <CategoryDialog org={org}/>}
    </FinanceIntro>
    <FinanceNotice status={q.status}/>
    <CategoriesView org={org} categories={categories} canEdit={canEdit}/>
  </>;
}
