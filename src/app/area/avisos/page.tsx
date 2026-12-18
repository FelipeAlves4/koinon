import Link from "next/link";
import {redirect} from "next/navigation";
import {getAreaContext} from "@/lib/area-data";
import {createClient} from "@/lib/supabase/server";
import {AreaShell} from "@/components/area-shell";
import {saveAnnouncement} from "./actions";
import {AnnouncementEditorFields} from "@/components/announcement-editor-fields";
import {EmptyState} from "@/components/ui/empty-state";
import "./announcements.css";
export const dynamic="force-dynamic";

type Announcement={id:string;title:string;body:string;status:string;audience:string;featured:boolean;visible_from:string|null;visible_until:string|null;published_at:string|null;updated_at:string};
export default async function ManageAnnouncements({searchParams}:{searchParams:Promise<{org?:string;edit?:string;status?:string}>}){
 const {org,edit,status}=await searchParams,context=await getAreaContext(org);
 if(!context||!context.memberships.some(m=>m.organization_id===context.organization.id&&m.role==="gestor"))redirect("/area?notice=access");
 const client=await createClient(),organizationId=context.organization.id;
 const [items,congregations]=await Promise.all([
  client.from("community_announcements").select("id,title,body,status,audience,featured,visible_from,visible_until,published_at,updated_at").eq("organization_id",organizationId).order("updated_at",{ascending:false}).limit(50),
  client.from("congregations").select("id,name").eq("organization_id",organizationId).eq("active",true).order("name")
 ]);
 const editing=((items.data??[]) as Announcement[]).find(item=>item.id===edit);
 const audience=editing?await client.from("community_announcement_audience").select("congregation_id").eq("organization_id",organizationId).eq("announcement_id",editing.id):null;
 const selected=new Set((audience?.data??[]).map(x=>x.congregation_id));
 const failed=Boolean(items.error||congregations.error||audience?.error);
 return <AreaShell context={context} module="avisos"><div className="announcement-manager"><header><h2>Avisos da comunidade</h2><p>Escreva para os membros da igreja. Nada é publicado antes de você revisar. Não coloque informações particulares de ninguém.</p></header>
 {status==="error"&&<p role="alert">Não foi possível salvar o aviso. Confira os dados e tente novamente.</p>}
 {status==="invalid"&&<p role="alert">Confira o título, o texto, quem vai ver e as datas.</p>}
 {failed&&<p role="alert">Não foi possível carregar os avisos. Atualize a página.</p>}
 <section className="platform-card" aria-labelledby="announcement-editor"><h3 id="announcement-editor">{editing?"Editar aviso":"Novo aviso"}</h3>
 <form action={saveAnnouncement} className="announcement-form"><input type="hidden" name="org" value={organizationId}/>{editing&&<input type="hidden" name="id" value={editing.id}/>}
 <AnnouncementEditorFields editing={editing} congregations={congregations.data??[]} selectedIds={selected}/>
 <div className="announcement-actions"><button className="button button-primary button-md" disabled={failed}>Salvar {editing?.status==="published"?"alterações":"rascunho"}</button>{editing&&<Link href={`/area/avisos/${editing.id}?org=${organizationId}`}>Ver prévia</Link>}</div></form></section>
 <section className="platform-card" aria-labelledby="announcement-list"><h3 id="announcement-list">Avisos criados</h3>{!items.data?.length?<EmptyState level={4} illustration="folhas" title="Seu primeiro aviso começa aqui" body="Escreva o título e o texto acima. Ele fica como rascunho até você publicar."/>:<ul className="announcement-manager-list">{((items.data??[]) as Announcement[]).map(item=><li key={item.id}><div><strong>{item.title}</strong><small>{item.status==="draft"?"Rascunho":item.status==="archived"?"Arquivado":"Publicado"}{item.featured?" · Destaque":""}</small></div><Link href={`/area/avisos/${item.id}?org=${organizationId}`}>Abrir</Link></li>)}</ul>}</section>
 </div></AreaShell>;
}
