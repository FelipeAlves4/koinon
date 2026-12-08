import { AreaShell } from "@/components/area-shell";
import { AreaDashboard } from "@/components/area-dashboard";
import { getAreaContext } from "@/lib/area-data";
import { getDashboardWork } from "@/lib/area-dashboard";
import { PendingAccess } from "@/components/pending-access";
import "./dashboard.css";

export const dynamic = "force-dynamic";

export default async function AreaPage({ searchParams }: { searchParams: Promise<{ org?: string }> }) {
  const { org } = await searchParams;
  const context = await getAreaContext(org);
  if (!context) return <PendingAccess/>;

  const work = await getDashboardWork(context);
  const connectEnabled = Boolean(work && process.env.KOINON_AI_CONNECT_ENABLED === "true");
  return <AreaShell context={context} module="visao-geral"><AreaDashboard context={context} work={work} connectEnabled={connectEnabled}/></AreaShell>;
}
