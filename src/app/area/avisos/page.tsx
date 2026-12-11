import Link from "next/link";
import {redirect} from "next/navigation";
import {getAreaContext} from "@/lib/area-data";
import {createClient} from "@/lib/supabase/server";
import {AreaShell} from "@/components/area-shell";
import {saveAnnouncement} from "./actions";
import "./announcements.css";
export const dynamic="force-dynamic";

type Announcement={id:string;title:string;body:string;status:string;audience:string;featured:boolean;visible_from:string|null;visible_until:string|null;published_at:string|null;updated_at:string};
function inputDate(value:string|null){return value?new Date(value).toISOString().slice(0,16):"";}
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
 return <AreaShell context={context} module="avisos"><div className="announcement-manager"><header><h2>Avisos da comunidade</h2><p>Escreva para os membros da igreja. Revise a prévia antes de publicar. Não inclua dados pastorais ou informações privadas de pessoas.</p></header>
 {status==="error"&&<p role="alert">Não foi possível salvar o aviso. Confira os dados e tente novamente.</p>}
 {status==="invalid"&&<p role="alert">Preencha título, conteúdo, audiência e período válido.</p>}
 {failed&&<p role="alert">Não foi possível carregar os avisos. Atualize a página.</p>}
 <section className="platform-card" aria-labelledby="announcement-editor"><h3 id="announcement-editor">{editing?"Editar aviso":"Novo aviso"}</h3>
 <form action={saveAnnouncement} className="announcement-form"><input type="hidden" name="org" value={organizationId}/>{editing&&<input type="hidden" name="id" value={editing.id}/>}
 <label>Título<input className="field" name="title" required minLength={3} maxLength={140} defaultValue={editing?.title??""}/></label>
 <label>Conteúdo<textarea className="field" name="body" required minLength={5} maxLength={10000} rows={8} defaultValue={editing?.body??""}/></label>
 <fieldset><legend>Audiência</legend><label><input type="radio" name="audience" value="all" defaultChecked={!editing||editing.audience==="all"}/> Igreja inteira</label><label><input type="radio" name="audience" value="congregations" defaultChecked={editing?.audience==="congregations"}/> Congregações selecionadas</label><div className="announcement-congregations">{(congregations.data??[]).map(c=><label key={c.id}><input type="checkbox" name="congregation" value={c.id} defaultChecked={selected.has(c.id)}/>{c.name}</label>)}</div></fieldset>
 <div className="announcement-dates"><label>Início da visibilidade (UTC)<input className="field" type="datetime-local" name="visible_from" defaultValue={inputDate(editing?.visible_from??null)}/></label><label>Fim da visibilidade (UTC)<input className="field" type="datetime-local" name="visible_until" defaultValue={inputDate(editing?.visible_until??null)}/></label></div><p>Para publicar, o início deve estar em até 30 dias e o fim precisa estar no futuro.</p>
 <label className="announcement-feature"><input type="checkbox" name="featured" defaultChecked={editing?.featured??false}/> Destacar na lista</label>
 <div className="announcement-actions"><button className="button button-primary button-md" disabled={failed}>Salvar {editing?.status==="published"?"alterações":"rascunho"}</button>{editing&&<Link href={`/area/avisos/${editing.id}?org=${organizationId}`}>Ver prévia</Link>}</div></form></section>
 <section className="platform-card" aria-labelledby="announcement-list"><h3 id="announcement-list">Avisos criados</h3>{!items.data?.length?<p>Nenhum aviso criado. Comece pelo rascunho acima.</p>:<ul className="announcement-manager-list">{((items.data??[]) as Announcement[]).map(item=><li key={item.id}><div><strong>{item.title}</strong><small>{item.status==="draft"?"Rascunho":item.status==="archived"?"Arquivado":"Publicado"}{item.featured?" · Destaque":""}</small></div><Link href={`/area/avisos/${item.id}?org=${organizationId}`}>Abrir</Link></li>)}</ul>}</section>
 </div></AreaShell>;
}
