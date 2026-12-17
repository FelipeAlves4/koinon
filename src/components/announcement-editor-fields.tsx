"use client";

import {useState} from "react";
import {announcementUtcToLocalInput} from "@/lib/announcement-datetime";

export type EditableAnnouncement={title:string;body:string;audience:string;featured:boolean;visible_from:string|null;visible_until:string|null};
export function AnnouncementEditorFields({editing,congregations,selectedIds}:{editing?:EditableAnnouncement;congregations:{id:string;name:string}[];selectedIds:ReadonlySet<string>}){
 const [title,setTitle]=useState(editing?.title??""),[body,setBody]=useState(editing?.body??"");
 return <>
  <div className="announcement-compose">
   <fieldset><legend>1. Mensagem</legend>
    <label>Título<input className="field" name="title" required minLength={3} maxLength={140} placeholder="Ex.: Culto especial no domingo" value={title} onChange={event=>setTitle(event.target.value)}/></label>
    <label>Conteúdo<textarea className="field" name="body" required minLength={5} maxLength={10000} rows={8} placeholder="Conte o que vai acontecer, quando e onde." value={body} onChange={event=>setBody(event.target.value)}/></label>
   </fieldset>
   <aside className="announcement-live" aria-label="Como o aviso vai aparecer"><small>Como vai aparecer</small><strong>{title.trim()||"Título do aviso"}</strong><p>{body.trim()||"O texto aparece aqui enquanto você escreve."}</p></aside>
  </div>
  <fieldset><legend>2. Quem vai ver</legend><label><input type="radio" name="audience" value="all" defaultChecked={!editing||editing.audience==="all"}/> Igreja inteira</label><label><input type="radio" name="audience" value="congregations" defaultChecked={editing?.audience==="congregations"}/> Congregações selecionadas</label><div className="announcement-congregations">{congregations.map(c=><label key={c.id}><input type="checkbox" name="congregation" value={c.id} defaultChecked={selectedIds.has(c.id)}/>{c.name}</label>)}</div></fieldset>
  <details className="announcement-when" open={Boolean(editing?.visible_from||editing?.visible_until)}><summary>3. Escolher quando aparece (opcional)</summary>
   <div className="announcement-dates"><label>Aparece a partir de<input className="field" type="datetime-local" name="visible_from" defaultValue={announcementUtcToLocalInput(editing?.visible_from??null)}/></label><label>Sai do ar em<input className="field" type="datetime-local" name="visible_until" defaultValue={announcementUtcToLocalInput(editing?.visible_until??null)}/></label></div>
   <p>Horário de Brasília. Para publicar, o começo pode ser no máximo daqui a 30 dias e o fim precisa estar no futuro.</p>
  </details>
  <label className="announcement-feature"><input type="checkbox" name="featured" defaultChecked={editing?.featured??false}/> Destacar na lista</label>
 </>;
}
