import { AreaShell, EmptyState } from "@/components/area-shell";
import { MessageTemplatesPanel, type MessageTemplate } from "@/components/message-templates-panel";
import { getAreaContext } from "@/lib/area-data";
import { createClient } from "@/lib/supabase/server";
import { WhatsAppCenter, type WhatsAppPerson } from "@/components/whatsapp-center";
import type { WhatsAppCampaign, WhatsAppChannel, WhatsAppConnection, WhatsAppTemplate } from "@/domain/whatsapp";
import Link from "next/link";
import "./whatsapp.css";
import "./central/central.css";

export const dynamic = "force-dynamic";

export default async function CommunicationPage({ searchParams }: { searchParams: Promise<{ org?: string }> }) {
  const query = await searchParams, context = await getAreaContext(query.org);
  if (!context) return <main className="access-state"><EmptyState title="Acesso pendente" body="Sua conta não possui vínculo ativo para este ambiente." /></main>;
  const s = await createClient();
  const result = await s.from("communication_templates").select("id,name,purpose,body,active,updated_at").eq("organization_id", context.organization.id).order("updated_at", { ascending: false });
  if (result.error) {
    console.error("templates load failed", result.error.code);
    return <AreaShell context={context} module="comunicacao"><EmptyState title="Modelos indisponíveis" body="Não foi possível carregar os modelos. Tente novamente em alguns minutos. Se continuar, peça ao gestor da sua igreja para conferir seu acesso." /></AreaShell>;
  }
  const whatsapp = process.env.KOINON_WHATSAPP_MESSAGING_ENABLED === "true" ? await getWhatsAppCenter(context.organization.id) : null;
  return <AreaShell context={context} module="comunicacao">
    {process.env.KOINON_WHATSAPP_CENTER_UI_ENABLED === "true" && <div className="cc-entry"><div><strong>Central de Comunicação</strong><p className="muted">Conexões, mensagens e atividade do WhatsApp em um só lugar.</p></div><Link className="button button-secondary button-md" href={`/area/comunicacao/central?org=${context.organization.id}`}>Abrir a Central</Link></div>}
    {whatsapp && <WhatsAppCenter organizationId={context.organization.id} {...whatsapp} />}
    <MessageTemplatesPanel organizationId={context.organization.id} templates={result.data as MessageTemplate[]} />
  </AreaShell>;
}

/** `null` hides the center: migration not applied or no manager membership. */
async function getWhatsAppCenter(organizationId: string) {
  const s = await createClient();
  const [connection, templates, campaigns, channels, campaignMeta, people, congregations] = await Promise.all([
    s.from("whatsapp_connections").select("waba_id,phone_number_id,display_phone,verified_name,quality_rating,state,mocked,paused,per_minute_limit,daily_limit,last_check_at,last_error,last_webhook_at").eq("organization_id", organizationId).maybeSingle(),
    s.from("whatsapp_templates").select("id,name,language,category,purpose,body,variables").eq("organization_id", organizationId).eq("status", "approved").order("name"),
    s.rpc("list_whatsapp_campaigns", { p_organization_id: organizationId }),
    s.from("whatsapp_channels").select("id,provider,state,sending_paused,connected_phone").eq("organization_id", organizationId),
    s.from("whatsapp_campaigns").select("id,channel_id,paused_at").eq("organization_id", organizationId).order("created_at", { ascending: false }).limit(50),
    s.from("people").select("id,name,status").eq("organization_id", organizationId).neq("status", "arquivado").order("name").limit(1000),
    s.from("congregations").select("id,name").eq("organization_id", organizationId).eq("active", true).order("name"),
  ]);
  if (connection.error || templates.error || campaigns.error || people.error || congregations.error || channels.error || campaignMeta.error) return null;
  const campaignMetaById = new Map((campaignMeta.data ?? []).map(item => [item.id, item]));
  return {
    connection: connection.data as WhatsAppConnection | null,
    templates: templates.data as WhatsAppTemplate[],
    campaigns: ((campaigns.data ?? []) as WhatsAppCampaign[]).map(campaign => ({
      ...campaign, ...campaignMetaById.get(campaign.id),
      provider: campaignMetaById.get(campaign.id)?.channel_id ? "evolution" : "cloud",
    })),
    channels: (channels.data ?? []) as WhatsAppChannel[],
    people: people.data as WhatsAppPerson[],
    congregations: congregations.data as { id: string; name: string }[],
  };
}
