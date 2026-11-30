import type { DemoData, Campaign, Person } from "./types";
import { uid } from "./logic";
export const eligibleForContact=(p:Person,orgId:string)=>p.orgId===orgId&&p.communication&&p.status!=="arquivado";
export function createCampaign(data:DemoData,orgId:string,title:string,body:string,ids:string[],dueDate:string):DemoData{
  if(!data.organizations.some(o=>o.id===orgId)||!title.trim()||!body.trim()||!/^\d{4}-\d{2}-\d{2}$/.test(dueDate))return data;
  const recipients=data.people.filter(p=>eligibleForContact(p,orgId)&&ids.includes(p.id)).map(p=>({personId:p.id,status:"pending" as const}));
  if(!recipients.length)return data;
  const campaign:Campaign={id:uid(),orgId,title:title.trim(),body:body.trim(),dueDate,recipients};
  return {...data,campaigns:[...(data.campaigns??[]),campaign]};
}
export function simulateRecipient(data:DemoData,orgId:string,campaignId:string,personId:string,today:string):DemoData{
  const c=(data.campaigns??[]).find(c=>c.orgId===orgId&&c.id===campaignId);
  const p=data.people.find(p=>p.id===personId&&eligibleForContact(p,orgId));
  if(!c||!p||c.dueDate>today||!c.recipients.some(r=>r.personId===personId&&r.status==="pending"))return data;
  return {...data,campaigns:(data.campaigns??[]).map(x=>x.id===campaignId&&x.orgId===orgId?{...x,recipients:x.recipients.map(r=>r.personId===personId?{...r,status:"simulated" as const}:r)}:x)};
}
export function prepareWelcomeTasks(data:DemoData,orgId:string,today:string):DemoData{
  const tasks=data.people.filter(p=>eligibleForContact(p,orgId)&&p.status==="visitante"&&p.createdAt<=today&&!data.tasks.some(t=>t.orgId===orgId&&t.id==="connect-welcome-"+p.id)).map(p=>({id:"connect-welcome-"+p.id,orgId,personId:p.id,title:"Preparar boas-vindas (Connect)",dueDate:today,done:false}));
  return tasks.length?{...data,tasks:[...data.tasks,...tasks]}:data;
}
