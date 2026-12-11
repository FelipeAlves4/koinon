"use client";
import {useEffect,useState} from "react";
import {markAnnouncementRead} from "@/app/comunidade/announcement-actions";
export function AnnouncementReadTracker({org,id}:{org:string;id:string}){
 const [state,setState]=useState<"pending"|"saved"|"error">("pending");
 useEffect(()=>{let active=true;void markAnnouncementRead(org,id).then(result=>{if(active)setState(result.ok?"saved":"error");}).catch(()=>{if(active)setState("error");});return()=>{active=false;};},[org,id]);
 return state==="error"?<p role="alert">Não foi possível registrar a leitura. Atualize a página para tentar novamente.</p>:state==="saved"?<p className="community-read-confirm" role="status">Leitura registrada.</p>:null;
}
