import { describe,it,expect } from "vitest";
import { createSeed } from "./seed";
import { createCampaign,simulateRecipient,prepareWelcomeTasks,validCampaignDate,eligibleForContact } from "./connect";
import { validStoredCampaigns,isDemoData } from "../repositories/demo-repository";
const today="2026-11-30";
describe("Koinon Connect",()=>{
 it("validates calendar dates",()=>{expect(validCampaignDate("2026-02-29")).toBe(false);expect(validCampaignDate("2028-02-29")).toBe(true);expect(validCampaignDate(today)).toBe(true);});
 it("excludes unauthorized and cross-organization recipients",()=>{
  const d=createSeed(),p=d.people.find(p=>eligibleForContact(p,"aurora"))!,q=d.people.find(p=>p.orgId==="caminho")!,r=d.people.find(p=>p.orgId==="aurora"&&!p.communication)!;
  const next=createCampaign(d,"aurora","Teste","Olá {nome}",[p.id,p.id,q.id,r.id],today);
  expect(next.campaigns?.[0].recipients).toEqual([{personId:p.id,status:"pending"}]);
 });
 it("blocks future, foreign and revoked contacts and records only once",()=>{
  const d=createSeed(),p=d.people.find(p=>eligibleForContact(p,"aurora"))!;
  const next=createCampaign(d,"aurora","Teste","Olá",[p.id],"2026-12-01"),c=next.campaigns![0];
  expect(simulateRecipient(next,"aurora",c.id,p.id,today)).toBe(next);
  expect(simulateRecipient(next,"caminho",c.id,p.id,"2026-12-01")).toBe(next);
  const revoked={...next,people:next.people.map(x=>x.id===p.id?{...x,communication:false}:x)};
  expect(simulateRecipient(revoked,"aurora",c.id,p.id,"2026-12-01")).toBe(revoked);
  const done=simulateRecipient(next,"aurora",c.id,p.id,"2026-12-01");
  expect(done.campaigns![0].recipients[0].status).toBe("simulated");
  expect(simulateRecipient(done,"aurora",c.id,p.id,"2026-12-01")).toBe(done);
 });
 it("generates welcome tasks only once for eligible visitors",()=>{
  const d=createSeed(),next=prepareWelcomeTasks(d,"aurora",today);
  const added=next.tasks.slice(d.tasks.length);
  expect(added.length).toBeGreaterThan(0);
  expect(added.every(t=>t.orgId==="aurora"&&d.people.some(p=>p.id===t.personId&&p.status==="visitante"&&p.communication))).toBe(true);
  expect(prepareWelcomeTasks(next,"aurora",today)).toBe(next);
 });
 it("accepts legacy storage and rejects malformed campaigns",()=>{
  expect(isDemoData(createSeed())).toBe(true);
  expect(validStoredCampaigns(undefined)).toBe(true);
  expect(validStoredCampaigns({})).toBe(false);
  expect(validStoredCampaigns([{id:"x",orgId:"aurora",title:"Teste",body:"Oi",dueDate:today,recipients:[{personId:"p",status:"sent"}]}])).toBe(false);
  expect(isDemoData({...createSeed(),campaigns:null})).toBe(false);
 });
});
