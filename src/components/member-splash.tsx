"use client";
import {useEffect,useRef,useState} from "react";
import Image from "next/image";
import {consentAllows} from "@/lib/consent/client";

let shownInMemory=false;
const sessionKey="salmo23:member-splash:v1";

export function MemberSplash({preview=false}:{preview?:boolean}){
 const [active,setActive]=useState(preview),[run,setRun]=useState(0);
 const root=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  if(preview||shownInMemory)return;
  shownInMemory=true;
  try{if(consentAllows("preferences")){if(sessionStorage.getItem(sessionKey))return;sessionStorage.setItem(sessionKey,"1");}}catch{/* Session storage may be unavailable. */}
  if(window.matchMedia("(prefers-reduced-motion: reduce)").matches)return;
  const frame=requestAnimationFrame(()=>setActive(true));
  return ()=>cancelAnimationFrame(frame);
 },[preview]);
 useEffect(()=>{
  if(!active)return;
  const animation=root.current?.getAnimations({subtree:false})[0];
  if(!animation){const frame=requestAnimationFrame(()=>setActive(false));return ()=>cancelAnimationFrame(frame);}
  let mounted=true;
  void animation.finished.then(()=>{if(mounted)setActive(false);}).catch(()=>{});
  return ()=>{mounted=false;};
 },[active,run]);
 if(!preview&&!active)return null;
 return <div key={run} ref={root} className={`member-splash${preview?" member-splash-preview":""}${active?" is-playing":""}`} aria-hidden={!preview} onAnimationEnd={event=>{if(event.target===event.currentTarget)setActive(false);}}>
  <div className="member-splash-center"><Image src="/brand/salmo23/simbolo.png" alt={preview?"Símbolo Salmo23: o Bom Pastor com uma ovelha":""} width={176} height={176} priority className="member-splash-symbol"/><strong className="member-splash-name">Salmo23</strong></div>
  {preview&&!active&&<button type="button" className="member-splash-replay" onClick={()=>{setRun(value=>value+1);setActive(true);}}>Reproduzir animação</button>}
 </div>;
}
