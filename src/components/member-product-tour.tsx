"use client";
import { useCallback,useEffect,useRef,useState } from "react";
import { saveMemberTourState } from "@/app/comunidade/tour-actions";
import { MEMBER_WELCOME_TOUR,type MemberTourProgress,type MemberTourStatus,type TourDefinition } from "@/lib/member-tours";
import {saveManagerTourState} from "@/app/area/tour-actions";
import {Brand} from "@/components/brand";

export function MemberProductTour({progress,preview=false,tour=MEMBER_WELCOME_TOUR,managerOrganizationId}:{progress:MemberTourProgress;preview?:boolean;tour?:TourDefinition;managerOrganizationId?:string}){
 const [open,setOpen]=useState(!progress||progress.status==="active");
 const [step,setStep]=useState(Math.min(progress?.step??0,tour.steps.length-1));
 const [busy,setBusy]=useState(false),[error,setError]=useState(false);
 const titleRef=useRef<HTMLHeadingElement>(null),returnFocus=useRef<HTMLElement|null>(null);
 const [position,setPosition]=useState({top:24,left:16});
 // A tela continua montada entre navegações (ex.: "Reiniciar tutorial"): segue o que o servidor enviar.
 const [seen,setSeen]=useState(progress);
 if(seen!==progress){setSeen(progress);setOpen(!progress||progress.status==="active");setStep(Math.min(progress?.step??0,tour.steps.length-1));}
 const current=tour.steps[step];

 const persist=useCallback(async(status:MemberTourStatus,nextStep:number)=>{
  if(busy)return;
  setBusy(true);setError(false);
  try{
   const result=preview?{ok:true}:managerOrganizationId?await saveManagerTourState(managerOrganizationId,status,nextStep):await saveMemberTourState(status,nextStep);
   if(!result.ok){setError(true);return;}
   if(status==="active")setStep(nextStep);
   else{
    const fallback=document.querySelector<HTMLElement>(managerOrganizationId?"[data-tour-target='manager-people']":"[data-tour-target='home-title']");
    const previous=returnFocus.current;
    const restore=previous?.isConnected&&!previous.closest(".community-tour")?previous:fallback;
    setOpen(false);
    restore?.focus();
    requestAnimationFrame(()=>{
     if(document.activeElement===document.body)restore?.focus();
    });
   }
  }catch{setError(true);}finally{setBusy(false);}
 },[busy,preview,managerOrganizationId]);

 useEffect(()=>{
  if(!open)return;
  if(!returnFocus.current&&document.activeElement instanceof HTMLElement&&document.activeElement!==document.body)
   returnFocus.current=document.activeElement;
  const targets=[...document.querySelectorAll<HTMLElement>(`[data-tour-target="${current.target}"]`)];
  const target=targets.find(item=>item.getClientRects().length>0);
  target?.classList.add("community-tour-target");
  if(target){const rect=target.getBoundingClientRect();if(rect.top<0||rect.bottom>window.innerHeight-100)target.scrollIntoView({behavior:"auto",block:"center"});}
  const place=()=>{
   if(!target)return;
   const rect=target.getBoundingClientRect();
   const left=Math.max(16,Math.min(rect.left,window.innerWidth-376));
   const top=rect.bottom+16+340<window.innerHeight?rect.bottom+16:Math.max(16,rect.top-345);
   setPosition({top,left});
  };
  place();titleRef.current?.focus();
  window.addEventListener("resize",place);window.addEventListener("scroll",place,{passive:true});
  return()=>{target?.classList.remove("community-tour-target");window.removeEventListener("resize",place);window.removeEventListener("scroll",place);};
 },[open,current]);
 useEffect(()=>{
  if(!open)return;
  const onKey=(event:KeyboardEvent)=>{if(event.key==="Escape"){event.preventDefault();void persist("skipped",step);}};
  document.addEventListener("keydown",onKey);
  return()=>document.removeEventListener("keydown",onKey);
 },[open,step,persist]);
 if(!open)return null;
 return <section className={`community-tour${step===0?" community-tour-welcome":""}`} role="dialog" aria-modal="false" aria-labelledby="community-tour-title" aria-describedby="community-tour-body" style={position}>
  {step===0&&<div className="community-tour-brand"><Brand/></div>}
  <p className="community-tour-count">{managerOrganizationId?"Conheça seu espaço de trabalho":"Conheça sua comunidade"} · {step+1} de {tour.steps.length}</p>
  <progress className="community-tour-progress" value={step+1} max={tour.steps.length} aria-label={`Etapa ${step+1} de ${tour.steps.length}`}/>
  <h2 id="community-tour-title" ref={titleRef} tabIndex={-1}>{current.title}</h2><p id="community-tour-body">{current.body}</p>
  {error&&<p className="community-tour-error" role="alert">Não foi possível salvar o tutorial. Tente novamente.</p>}
  <div className="community-tour-actions"><button type="button" disabled={busy} onClick={()=>void persist("skipped",step)}>Pular</button>
   {step>0&&<button type="button" disabled={busy} onClick={()=>void persist("active",step-1)}>Voltar</button>}
   <button type="button" disabled={busy} onClick={()=>void persist(step===tour.steps.length-1?"completed":"active",Math.min(step+1,tour.steps.length-1))}>{step===tour.steps.length-1?"Concluir":"Avançar"}</button>
  </div>
 </section>;
}
