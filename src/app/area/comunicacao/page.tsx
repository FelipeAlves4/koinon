import { AreaShell, EmptyState } from "@/components/area-shell";
import { MessageTemplatesPanel, type MessageTemplate } from "@/components/message-templates-panel";
import { CampaignsWorkspace, type CampaignDraftView } from "@/components/communication-center/campaigns";
import { CommunicationCenter } from "@/components/communication-center/center";
import { getAreaContext } from "@/lib/area-data";
import { createClient } from "@/lib/supabase/server";
import { centerEnabled, simulationEnabled } from "@/lib/whatsapp-center-bff";
import type { WhatsAppCampaign, WhatsAppChannel, WhatsAppConnection, WhatsAppTemplate } from "@/domain/whatsapp";
import { WhatsAppCenter } from "@/components/whatsapp-center";
import "./whatsapp.css";
import "./central/central.css";

export const dynamic = "force-dynamic";

export default async function CommunicationPage({ searchParams }: { searchParams: Promise<{ org?: string; campaign?: string }> }) {
  const query = await searchParams, context = await getAreaContext(query.org);
  if (!context) return <main className="access-state"><EmptyState title="Acesso pendente" body="Sua conta não possui vínculo ativo para este ambiente." /></main>;
  const supabase = await createClient();
  const templatesResult = await supabase.from("communication_templates")
    .select("id,name,purpose,body,active,updated_at").eq("organization_id", context.organization.id)
    .order("updated_at", { ascending: false });
  if (templatesResult.error) {
    console.error("communication templates load failed", templatesResult.error.code);
    return <AreaShell context={context} module="comunicacao"><EmptyState title="Modelos indisponíveis" body="Não foi possível carregar os modelos. Tente novamente em alguns minutos." /></AreaShell>;
  }
  const templates = (templatesResult.data ?? []) as MessageTemplate[];
  const manager = context.memberships.some(m => m.organization_id === context.organization.id && m.role === "gestor" && m.active);

  if (!centerEnabled()) {
    const legacy = process.env.KOINON_WHATSAPP_MESSAGING_ENABLED === "true" ? await getWhatsAppCenter(context.organization.id) : null;
    return <AreaShell context={context} module="comunicacao">
      {legacy && <WhatsAppCenter organizationId={context.organization.id} {...legacy} />}
      <MessageTemplatesPanel organizationId={context.organization.id} templates={templates} />
    </AreaShell>;
  }

  const legacy = await getWhatsAppCenter(context.organization.id);
  let drafts: CampaignDraftView[] = [];
  if (manager && process.env.KOINON_WHATSAPP_CAMPAIGN_DRAFTS_ENABLED === "true") {
    const result = await supabase.rpc("list_whatsapp_campaign_drafts", { p_organization_id: context.organization.id });
    if (result.error) console.error("campaign drafts load failed", result.error.code);
    else drafts = (result.data ?? []) as CampaignDraftView[];
  }
  const data = legacy ?? emptyCenterData;
  const scheduleRequested = query.campaign === "schedule";
  const campaignContent = <CampaignsWorkspace
    organizationId={context.organization.id}
    people={data.people}
    congregations={data.congregations}
    channels={data.channels}
    drafts={drafts}
    campaigns={data.campaigns}
    templates={data.templates}
    draftsEnabled={manager && process.env.KOINON_WHATSAPP_CAMPAIGN_DRAFTS_ENABLED === "true"}
    authorizationEnabled={process.env.KOINON_WHATSAPP_CAMPAIGN_AUTHORIZATION_ENABLED === "true"}
    scheduleRequested={scheduleRequested}
  />;
  const templateContent = <MessageTemplatesPanel organizationId={context.organization.id} templates={templates} />;
  return <AreaShell context={context} module="comunicacao">
    <CommunicationCenter key={query.campaign ?? "overview"} organizationId={context.organization.id} simulationEnabled={simulationEnabled()}
      initialTab={query.campaign ? "campaigns" : "overview"} scheduleRequested={scheduleRequested}
      campaignsContent={campaignContent} templatesContent={templateContent} canCreateDrafts={manager} />
  </AreaShell>;
}

const emptyCenterData = { connection: null as WhatsAppConnection | null, templates: [] as WhatsAppTemplate[], campaigns: [] as WhatsAppCampaign[], channels: [] as WhatsAppChannel[], people: [] as { id: string; name: string; status: string; congregation_id: string | null }[], congregations: [] as { id: string; name: string }[] };

/** Manager-scoped reads use the signed-in Supabase session and existing RLS/RPC policies. */
async function getWhatsAppCenter(organizationId: string) {
  const s = await createClient();
  const [connection, templates, campaigns, channels, campaignMeta, people, congregations] = await Promise.all([
    s.from("whatsapp_connections").select("waba_id,phone_number_id,display_phone,verified_name,quality_rating,state,mocked,paused,per_minute_limit,daily_limit,last_check_at,last_error,last_webhook_at").eq("organization_id", organizationId).maybeSingle(),
    s.from("whatsapp_templates").select("id,name,language,category,purpose,body,variables").eq("organization_id", organizationId).eq("status", "approved").order("name"),
    s.rpc("list_whatsapp_campaigns", { p_organization_id: organizationId }),
    s.from("whatsapp_channels").select("id,provider,state,sending_paused,connected_phone").eq("organization_id", organizationId),
    s.from("whatsapp_campaigns").select("id,channel_id,paused_at,scheduled_at,schedule_timezone,authorized_at,lifecycle_state").eq("organization_id", organizationId).order("created_at", { ascending: false }).limit(100),
    s.from("people").select("id,name,status,congregation_id").eq("organization_id", organizationId).neq("status", "arquivado").order("name").limit(1000),
    s.from("congregations").select("id,name").eq("organization_id", organizationId).eq("active", true).order("name"),
  ]);
  if (connection.error || templates.error || campaigns.error || people.error || congregations.error || channels.error || campaignMeta.error) {
    console.error("communication data load failed", connection.error?.code ?? templates.error?.code ?? campaigns.error?.code ?? people.error?.code ?? congregations.error?.code ?? channels.error?.code ?? campaignMeta.error?.code);
    return null;
  }
  const campaignMetaById = new Map((campaignMeta.data ?? []).map(item => [item.id, item]));
  return {
    connection: connection.data as WhatsAppConnection | null,
    templates: templates.data as WhatsAppTemplate[],
    campaigns: ((campaigns.data ?? []) as WhatsAppCampaign[]).map(campaign => ({
      ...campaign, ...campaignMetaById.get(campaign.id),
      provider: campaignMetaById.get(campaign.id)?.channel_id ? "evolution" : "cloud",
    })),
    channels: (channels.data ?? []) as WhatsAppChannel[],
    people: people.data as { id: string; name: string; status: string; congregation_id: string | null }[],
    congregations: congregations.data as { id: string; name: string }[],
  };
}
