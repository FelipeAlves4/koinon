"use client";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { createSeed } from "@/domain/seed";
import type { DemoData } from "@/domain/types";
import { LocalDemoRepository } from "@/repositories/demo-repository";
type Ctx={data:DemoData;ready:boolean;orgId:string;setOrgId:(id:string)=>void;update:(fn:(d:DemoData)=>DemoData)=>void;reset:()=>void;notice:string;announce:(message:string)=>void};
const Context=createContext<Ctx|null>(null);
const repo=new LocalDemoRepository();
export function DemoProvider({children}:{children:React.ReactNode}){
  const [data,setData]=useState<DemoData>(createSeed);
  const [ready,setReady]=useState(false);
  const [orgId,setOrg]=useState("aurora");
  const [notice,announce]=useState("");
  useEffect(()=>{const timer=setTimeout(()=>{const loaded=repo.load();setData(loaded);const saved=sessionStorage.getItem("koinon:active-org");if(saved&&loaded.organizations.some(o=>o.id===saved))setOrg(saved);setReady(true);},0);return ()=>clearTimeout(timer);},[]);
  const value=useMemo<Ctx>(()=>({data,ready,orgId,setOrgId:(id)=>{if(data.organizations.some(o=>o.id===id)){setOrg(id);sessionStorage.setItem("koinon:active-org",id);}},update:(fn)=>setData(prev=>{const next=fn(prev);repo.save(next);return next;}),reset:()=>{setData(repo.reset());setOrg("aurora");sessionStorage.setItem("koinon:active-org","aurora");announce("Dados demonstrativos restaurados.");},notice,announce}),[data,ready,orgId,notice]);
  return <Context.Provider value={value}>{children}<div className="toast" role="status" aria-live="polite">{notice}</div></Context.Provider>;
}
export function useDemo(){const value=useContext(Context);if(!value)throw Error("DemoProvider ausente");return value;}
