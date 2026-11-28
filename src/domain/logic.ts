import type { Attendance, DemoData, Journey, Person, Stage } from "./types";
export const uid = () => typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(36).slice(2)}`;
export const isoToday = () => new Date().toISOString().slice(0,10);
export function scope(data: DemoData, orgId: string) { return {
  people: data.people.filter(x=>x.orgId===orgId), visits:data.visits.filter(x=>x.orgId===orgId), journeys:data.journeys.filter(x=>x.orgId===orgId), tasks:data.tasks.filter(x=>x.orgId===orgId), contacts:data.contacts.filter(x=>x.orgId===orgId), ministries:data.ministries.filter(x=>x.orgId===orgId), groups:data.groups.filter(x=>x.orgId===orgId), events:data.events.filter(x=>x.orgId===orgId), attendance:data.attendance.filter(x=>x.orgId===orgId), registrations:data.registrations.filter(x=>x.orgId===orgId), congregations:data.congregations.filter(x=>x.orgId===orgId), templates:data.templates.filter(x=>x.orgId===orgId) } }
export function indicators(data: DemoData, orgId: string, congregationId = "all") {
  const s=scope(data,orgId), people=s.people.filter(p=>congregationId==="all"||p.congregationId===congregationId), ids=new Set(people.map(p=>p.id));
  const members=people.filter(p=>p.status==="membro").length, visitors=people.filter(p=>p.status==="visitante").length;
  const journeys=s.journeys.filter(j=>ids.has(j.personId));
  const tasks=s.tasks.filter(t=>!t.done && (!t.personId||ids.has(t.personId)));
  const events=s.events.filter(e=>congregationId==="all"||e.congregationId===congregationId);
  const eventIds=new Set(events.map(e=>e.id));
  const attendance=s.attendance.filter(a=>eventIds.has(a.eventId));
  const months=Array.from({length:6},(_,i)=>{const d=new Date(2026,5+i,1);const key=d.toISOString().slice(0,7);return { month:new Intl.DateTimeFormat("pt-BR",{month:"short"}).format(d), total:attendance.filter(a=>a.date.startsWith(key)).length };});
  return { members, visitors, newMembers:people.filter(p=>p.status==="membro"&&(p.memberSince||p.createdAt).startsWith(isoToday().slice(0,7))).length, pending:journeys.filter(j=>j.stage!=="integrado").length, overdue:tasks.filter(t=>t.dueDate<isoToday()).length, attendance:attendance.length, upcoming:events.filter(e=>!e.cancelled&&e.date>=isoToday()).length, months };
}
export function addPerson(data: DemoData, person: Omit<Person,"id"|"createdAt">): DemoData {
  if (!data.organizations.some(o=>o.id===person.orgId) || !data.congregations.some(c=>c.id===person.congregationId&&c.orgId===person.orgId)) throw Error("Organização ou congregação inválida.");
  const normalized=person.name.trim().toLocaleLowerCase("pt-BR");
  if (data.people.some(p=>p.orgId===person.orgId&&p.status!=="arquivado"&&p.name.trim().toLocaleLowerCase("pt-BR")===normalized)) throw Error("Já existe uma pessoa com esse nome nesta igreja.");
  return {...data,people:[...data.people,{...person,id:uid(),name:person.name.trim(),createdAt:isoToday()}]};
}
export function convertVisitor(data: DemoData, orgId:string, personId:string): DemoData {
  const p=data.people.find(x=>x.id===personId&&x.orgId===orgId);
  if(!p||p.status!=="visitante") throw Error("Visitante não encontrado.");
  return {...data,people:data.people.map(x=>x.id===personId?{...x,status:"membro" as const,memberSince:isoToday()}:x)};
}
export function moveJourney(data:DemoData,orgId:string,journeyId:string,to:Stage):DemoData {
  const j=data.journeys.find(x=>x.id===journeyId&&x.orgId===orgId);
  if(!j) throw Error("Acompanhamento não encontrado.");
  if(j.stage===to) return data;
  return {...data,journeys:data.journeys.map(x=>x.id===journeyId?{...x,stage:to,updatedAt:isoToday()}:x),history:[...data.history,{id:uid(),orgId,journeyId,from:j.stage,to,at:isoToday()}]};
}
export function registerAttendance(data:DemoData, attendance:Omit<Attendance,"id">):DemoData {
  if(!data.events.some(e=>e.id===attendance.eventId&&e.orgId===attendance.orgId&&!e.cancelled)||!data.people.some(p=>p.id===attendance.personId&&p.orgId===attendance.orgId)) throw Error("Evento ou pessoa inválida.");
  if(data.attendance.some(a=>a.orgId===attendance.orgId&&a.eventId===attendance.eventId&&a.personId===attendance.personId)) return data;
  return {...data,attendance:[...data.attendance,{...attendance,id:uid()}]};
}
export function addJourney(data:DemoData, journey:Omit<Journey,"id"|"updatedAt">):DemoData {
  if(!data.people.some(p=>p.id===journey.personId&&p.orgId===journey.orgId)) throw Error("Pessoa inválida.");
  if(data.journeys.some(j=>j.orgId===journey.orgId&&j.personId===journey.personId)) throw Error("Esta pessoa já possui um acompanhamento.");
  const id=uid();return {...data,journeys:[...data.journeys,{...journey,id,updatedAt:isoToday()}],history:[...data.history,{id:uid(),orgId:journey.orgId,journeyId:id,to:journey.stage,at:isoToday()}]};
}
