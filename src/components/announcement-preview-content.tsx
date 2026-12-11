export type PreviewAnnouncement={title:string;body:string;status:string;audience:string;featured:boolean;visible_from:string|null;visible_until:string|null};
export function AnnouncementPreviewContent({item,audienceCount,readCount}:{item:PreviewAnnouncement;audienceCount:number;readCount:number|null}){
 return <><div className="announcement-preview-head"><p>{item.status==="draft"?"Prévia · rascunho":item.status==="archived"?"Arquivado":"Publicado"}{item.featured?" · destaque":""}</p><h2>{item.title}</h2><p>Audiência: {item.audience==="all"?"igreja inteira":`${audienceCount} congregação(ões)`}. {item.visible_from||item.visible_until?"O período de visibilidade restringe a leitura dos membros.":"Sem período definido."}</p></div>
  <div className="announcement-preview-body">{item.body}</div><p className="announcement-read-count">{readCount===null?"Leituras indisponíveis":`${readCount} leitura(s) registradas`}</p></>;
}
