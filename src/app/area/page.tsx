import { AreaShell } from "@/components/area-shell";
import { AreaDashboard } from "@/components/area-dashboard";
import { getAreaContext } from "@/lib/area-data";
import { getDashboardWork } from "@/lib/area-dashboard";
import { PendingAccess } from "@/components/pending-access";
import {MemberProductTour} from "@/components/member-product-tour";
import {managerTourDefinition,managerTourId,MANAGER_TOUR_VERSION} from "@/lib/manager-tours";
import type {MemberTourProgress} from "@/lib/member-tours";
import {createClient} from "@/lib/supabase/server";
import {redirect} from "next/navigation";
import {authConfigured} from "@/lib/pilot-auth";
import {getFirstSteps} from "@/lib/first-steps";
import {loadDailyScripture} from "@/lib/daily-scripture";
import "./dashboard.css";
import "../comunidade/community-app.css";
import "../comunidade/community-experience.css";

export const dynamic = "force-dynamic";

export default async function AreaPage({ searchParams }: { searchParams: Promise<{ org?: string }> }) {
  const { org } = await searchParams;
  const context = await getAreaContext(org);
  if (!context) {
    if(authConfigured()){
      const {data:churches}=await (await createClient()).rpc("my_member_churches");
      if(Array.isArray(churches)&&churches.length)redirect("/comunidade");
    }
    return <PendingAccess/>;
  }

  const isManager=context.memberships.some(m=>m.organization_id===context.organization.id&&m.role==="gestor");
  // O progresso do tour não depende do trabalho do dia: as duas consultas correm juntas (o tour só vale com `work`).
  const [work,firstSteps,scripture,tourResult]=await Promise.all([getDashboardWork(context),getFirstSteps(context),(async()=>loadDailyScripture(await createClient()))(),isManager?(async()=>(await createClient()).from("member_tour_progress").select("status,step").eq("tour_id",managerTourId(context.organization.id)).eq("version",MANAGER_TOUR_VERSION).maybeSingle())():null]);
  const connectEnabled = Boolean(work && process.env.KOINON_AI_CONNECT_ENABLED === "true");
  const tour=work?tourResult:null;
  return <AreaShell context={context} module="visao-geral"><AreaDashboard context={context} work={work} connectEnabled={connectEnabled} firstSteps={firstSteps} verse={scripture.verse}/>
    {tour?.error&&<p role="status">O tutorial está temporariamente indisponível. O espaço de trabalho continua acessível.</p>}
    {tour&&!tour.error&&<MemberProductTour progress={tour.data as MemberTourProgress} tour={managerTourDefinition(connectEnabled)} managerOrganizationId={context.organization.id}/>}
  </AreaShell>;
}
