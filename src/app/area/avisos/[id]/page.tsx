import Link from "next/link";
import {notFound,redirect} from "next/navigation";
import {getAreaContext} from "@/lib/area-data";
import {createClient} from "@/lib/supabase/server";
import {AreaShell} from "@/components/area-shell";
import {AnnouncementConfirmForm} from "@/components/announcement-confirm-form";
import {archiveAnnouncement,publishAnnouncement} from "../actions";
import "../announcements.css";
export const dynamic="force-dynamic";
export default async function AnnouncementPreview({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{org?:string;status?:string}>}){
 const [{id},{org,status}]=await Promise.all([params,searchParams]),context=await getAreaContext(org);
 if(!context||!context.memberships.some(m=>m.organization_id===context.organization.id&&m.role==="gestor"))redirect("/area?notice=access");
 const client=await createClient(),organizationId=context.organization.id;
 const [item,readers,audience]=await Promise.all([
  client.from("community_announcements").select("id,title,body,status,audience,featured,visible_from,visible_until,published_at,updated_at").eq("organization_id",organizationId).eq("id",id).maybeSingle(),
  client.rpc("community_announcement_read_count",{p_organization_id:organizationId,p_id:id}),
  client.from("community_announcement_audience").select("congregation_id").eq("organization_id",organizationId).eq("announcement_id",id)
 ]);
 if(!item.data)notFound();
 const a=item.data;
 return <AreaShell context={context} module="avisos"><div className="announcement-manager announcement-preview"><Link href={`/area/avisos?org=${organizationId}`}>← Voltar aos avisos</Link>
 {status==="error"&&<p role="alert">Não foi possível concluir a ação. Atualize a página e tente novamente.</p>}{["saved","published","archived"].includes(status??"")&&<p role="status">{status==="saved"?"Rascunho salvo.":status==="published"?"Aviso publicado.":"Aviso arquivado."}</p>}
 <div className="announcement-preview-head"><p>{a.status==="draft"?"Prévia · rascunho":a.status==="archived"?"Arquivado":"Publicado"}{a.featured?" · destaque":""}</p><h2>{a.title}</h2><p>Audiência: {a.audience==="all"?"igreja inteira":`${audience.data?.length??0} congregação(ões)`}. {a.visible_from||a.visible_until?"O período de visibilidade restringe a leitura dos membros.":"Sem período definido."}</p></div>
 <div className="announcement-preview-body">{a.body}</div><p className="announcement-read-count">{readers.error?"Leituras indisponíveis":`${readers.data??0} leitura(s) registradas`}</p>
 {a.status!=="archived"&&<div className="announcement-actions"><Link className="button button-secondary button-md" href={`/area/avisos?org=${organizationId}&edit=${id}`}>Editar</Link>{a.status==="draft"&&<AnnouncementConfirmForm action={publishAnnouncement} org={organizationId} id={id} label="Publicar aviso" question="Publicar este aviso para a audiência selecionada?"/>}<AnnouncementConfirmForm action={archiveAnnouncement} org={organizationId} id={id} label="Arquivar aviso" question="Arquivar este aviso? Ele deixará de aparecer para os membros."/></div>}
 </div></AreaShell>;
}
