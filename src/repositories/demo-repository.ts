import { createSeed } from "@/domain/seed";
import { validCampaignDate } from "@/domain/connect";
import type { DemoData } from "@/domain/types";
export interface DemoRepository { load(): DemoData; save(data:DemoData):void; reset():DemoData; }
const KEY="koinon:demo:v1";
export class LocalDemoRepository implements DemoRepository {
  load():DemoData { try { const raw=localStorage.getItem(KEY); if(!raw) return this.reset(); const value:unknown=JSON.parse(raw); if(!isDemoData(value)) return this.reset(); return value; } catch { return this.reset(); } }
  save(data:DemoData){localStorage.setItem(KEY,JSON.stringify(data));}
  reset(){const data=createSeed();this.save(data);return data;}
}
export function isDemoData(value:unknown):value is DemoData { if(!value||typeof value!=="object") return false; const v=value as Record<string,unknown>;const collections=["organizations","congregations","people","visits","journeys","history","tasks","contacts","ministries","groups","events","registrations","attendance","templates"];if(v.version!==1||!collections.every(k=>Array.isArray(v[k])))return false;const has=(item:unknown,fields:string[])=>!!item&&typeof item==="object"&&fields.every(field=>typeof (item as Record<string,unknown>)[field]==="string");if(!validStoredCampaigns(v.campaigns))return false;return (v.organizations as unknown[]).every(x=>has(x,["id","name","city"]))&&(v.congregations as unknown[]).every(x=>has(x,["id","orgId","name"]))&&(v.people as unknown[]).every(x=>has(x,["id","orgId","name","status","congregationId"])&&typeof (x as Record<string,unknown>).communication==="boolean")&&(v.visits as unknown[]).every(x=>has(x,["id","orgId","personId","date"]))&&(v.journeys as unknown[]).every(x=>has(x,["id","orgId","personId","stage"]))&&(v.events as unknown[]).every(x=>has(x,["id","orgId","congregationId","title","date"]))&&(v.attendance as unknown[]).every(x=>has(x,["id","orgId","personId","eventId","date"])); }

export function validStoredCampaigns(value:unknown):boolean {
  if(value===undefined)return true;
  if(!Array.isArray(value))return false;
  const keys=new Set<string>();
  for(const item of value){
    if(!item||typeof item!=="object")return false;
    const c=item as Record<string,unknown>;
    if(typeof c.id!=="string"||typeof c.orgId!=="string"||typeof c.title!=="string"||typeof c.body!=="string"||typeof c.dueDate!=="string"||!validCampaignDate(c.dueDate)||!Array.isArray(c.recipients))return false;
    const key=c.orgId+":"+c.id;if(keys.has(key))return false;keys.add(key);
    const people=new Set<string>();
    for(const raw of c.recipients){
      if(!raw||typeof raw!=="object")return false;
      const r=raw as Record<string,unknown>;
      if(typeof r.personId!=="string"||people.has(r.personId)||(r.status!=="pending"&&r.status!=="simulated"))return false;
      people.add(r.personId);
    }
  }
  return true;
}
