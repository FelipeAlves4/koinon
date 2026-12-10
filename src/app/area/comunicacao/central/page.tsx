import Link from "next/link";
import { AreaShell, EmptyState } from "@/components/area-shell";
import { CommunicationCenter } from "@/components/communication-center/center";
import { getAreaContext } from "@/lib/area-data";
import { centerEnabled, simulationEnabled } from "@/lib/whatsapp-center-bff";
import "../whatsapp.css";
import "./central.css";

export const dynamic = "force-dynamic";

export default async function CommunicationCenterPage({ searchParams }: { searchParams: Promise<{ org?: string }> }) {
  const query = await searchParams, context = await getAreaContext(query.org);
  if (!context) return <main className="access-state"><EmptyState title="Acesso pendente" body="Sua conta não possui vínculo ativo para este ambiente." /></main>;
  if (!centerEnabled()) return <AreaShell context={context} module="comunicacao"><EmptyState title="Central de Comunicação indisponível" body="Este recurso ainda não está habilitado para a sua igreja neste ambiente." /></AreaShell>;
  return <AreaShell context={context} module="comunicacao">
    <p><Link className="text-link" href={`/area/comunicacao?org=${context.organization.id}`}>← Voltar para Comunicação</Link></p>
    <CommunicationCenter organizationId={context.organization.id} simulationEnabled={simulationEnabled()} />
  </AreaShell>;
}
