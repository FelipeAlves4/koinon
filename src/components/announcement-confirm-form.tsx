"use client";
export function AnnouncementConfirmForm({action,org,id,label,question}:{action:(form:FormData)=>void;org:string;id:string;label:string;question:string}){
 return <form action={action} onSubmit={event=>{if(!window.confirm(question))event.preventDefault();}}>
  <input type="hidden" name="org" value={org}/><input type="hidden" name="id" value={id}/>
  <button className="button button-secondary button-md" type="submit">{label}</button>
 </form>;
}
