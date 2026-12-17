import { redirect } from "next/navigation";
import { getAreaContext } from "@/lib/area-data";
import { createClient } from "@/lib/supabase/server";
import { AreaShell } from "@/components/area-shell";
import { CongregationsView, type Church } from "@/components/congregations-view";
import { CONGREGATION_MESSAGES } from "@/lib/congregations";
import "../membros/members.css";
export const dynamic = "force-dynamic";
export const metadata = { title: "Congregações" };

export default async function CongregationSettings({ searchParams }: { searchParams: Promise<{ org?: string; status?: string }> }) {
  const { org, status } = await searchParams;
  const context = await getAreaContext(org);
  if (!context || !context.memberships.some(m => m.organization_id === context.organization.id && m.role === "gestor" && m.active)) redirect("/area?notice=access");
  const organizationId = context.organization.id;
  const s = await createClient();
  const { data, error } = await s.from("congregations").select("id,name,city,state,active").eq("organization_id", organizationId).order("active", { ascending: false }).order("name");
  const churches = (data ?? []) as Church[];
  const message = status ? CONGREGATION_MESSAGES[status] : undefined;
  return <AreaShell context={context} module="congregacoes"><CongregationsView organizationId={organizationId} organizationName={context.organization.name} churches={churches} error={Boolean(error)} message={message} /></AreaShell>;
}
