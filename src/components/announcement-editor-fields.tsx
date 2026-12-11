import {announcementUtcToLocalInput} from "@/lib/announcement-datetime";

export type EditableAnnouncement={title:string;body:string;audience:string;featured:boolean;visible_from:string|null;visible_until:string|null};
export function AnnouncementEditorFields({editing,congregations,selectedIds}:{editing?:EditableAnnouncement;congregations:{id:string;name:string}[];selectedIds:ReadonlySet<string>}){
 return <>
  <label>Título<input className="field" name="title" required minLength={3} maxLength={140} defaultValue={editing?.title??""}/></label>
  <label>Conteúdo<textarea className="field" name="body" required minLength={5} maxLength={10000} rows={8} defaultValue={editing?.body??""}/></label>
  <fieldset><legend>Audiência</legend><label><input type="radio" name="audience" value="all" defaultChecked={!editing||editing.audience==="all"}/> Igreja inteira</label><label><input type="radio" name="audience" value="congregations" defaultChecked={editing?.audience==="congregations"}/> Congregações selecionadas</label><div className="announcement-congregations">{congregations.map(c=><label key={c.id}><input type="checkbox" name="congregation" value={c.id} defaultChecked={selectedIds.has(c.id)}/>{c.name}</label>)}</div></fieldset>
  <div className="announcement-dates"><label>Início da visibilidade (horário de Brasília)<input className="field" type="datetime-local" name="visible_from" defaultValue={announcementUtcToLocalInput(editing?.visible_from??null)}/></label><label>Fim da visibilidade (horário de Brasília)<input className="field" type="datetime-local" name="visible_until" defaultValue={announcementUtcToLocalInput(editing?.visible_until??null)}/></label></div><p>As datas são exibidas no horário de Brasília e salvas em UTC. Para publicar, o início deve estar em até 30 dias e o fim precisa estar no futuro.</p>
  <label className="announcement-feature"><input type="checkbox" name="featured" defaultChecked={editing?.featured??false}/> Destacar na lista</label>
 </>;
}
