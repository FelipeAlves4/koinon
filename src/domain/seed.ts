import type { DemoData, Organization, Person, Stage } from "./types";
const first = ["Ana", "Beatriz", "Carla", "Daniel", "Eduardo", "Fernanda", "Gabriel", "Helena", "Igor", "Joana", "Larissa", "Marcos", "Natália", "Paulo", "Rafaela", "Samuel", "Tereza", "Vinícius", "Yara", "André"];
const last = ["Almeida", "Barbosa", "Cardoso", "Dias", "Ferreira", "Gomes", "Lima", "Martins", "Oliveira", "Pereira", "Ribeiro", "Santos", "Silva", "Souza", "Teixeira"];
const date = (month: number, day: number) => `2026-${String(month).padStart(2,"0")}-${String(day).padStart(2,"0")}`;
export function createSeed(): DemoData {
  const organizations: Organization[] = [{ id: "aurora", name: "Comunidade Aurora", city: "São Paulo", status: "demonstração" }, { id: "caminho", name: "Igreja Caminho", city: "Campinas", status: "demonstração" }];
  const data: DemoData = { version: 1, organizations, congregations: [], people: [], visits: [], journeys: [], history: [], tasks: [], contacts: [], ministries: [], groups: [], events: [], registrations: [], attendance: [], templates: [] };
  for (const [oi, org] of organizations.entries()) {
    const congCount = oi === 0 ? 3 : 1;
    for (let c = 0; c < congCount; c++) data.congregations.push({ id: `${org.id}-c${c+1}`, orgId: org.id, name: oi === 0 ? ["Sede", "Zona Norte", "Vila Mariana"][c] : "Sede", city: org.city });
    const members = oi === 0 ? 150 : 40, visitors = oi === 0 ? 35 : 12;
    for (let i = 0; i < members + visitors; i++) {
      const p: Person = { id: `${org.id}-p${i+1}`, orgId: org.id, name: `${first[(i + oi*4) % first.length]} ${last[(Math.floor(i/first.length)+i*3) % last.length]}`, status: i < members ? "membro" : "visitante", congregationId: `${org.id}-c${i % congCount+1}`, communication: i % 7 !== 0, createdAt: date(i < members ? 5 + i % 6 : 9 + i % 3, i % 27 + 1) };
      data.people.push(p);
      if (i >= members) data.visits.push({ id: `${org.id}-v${i}`, orgId: org.id, personId: p.id, date: date(10 + i % 2, i % 25 + 1) });
    }
    const ministryCount = oi === 0 ? 8 : 4, groupCount = oi === 0 ? 10 : 3;
    for (let i=0;i<ministryCount;i++) data.ministries.push({ id: `${org.id}-m${i+1}`, orgId: org.id, congregationId: `${org.id}-c${i%congCount+1}`, name: ["Acolhimento","Música","Infantil","Juventude","Comunicação","Ação social","Intercessão","Ensino"][i], leaderId: `${org.id}-p${i+1}`, schedule: "Domingo, 9h", location: "Espaço da congregação", capacity: 30, active: true });
    for (let i=0;i<groupCount;i++) data.groups.push({ id: `${org.id}-g${i+1}`, orgId: org.id, congregationId: `${org.id}-c${i%congCount+1}`, name: `Grupo de encontro ${i+1}`, leaderId: `${org.id}-p${i+1}`, schedule: ["Terça, 19h30","Quarta, 20h","Sábado, 16h"][i%3], location: "Casa de família", capacity: 15, active: true });
    for (let i=0;i<Math.min(members, groupCount*10);i++) data.people.find(p=>p.id===`${org.id}-p${i+1}`)!.groupId = `${org.id}-g${i%groupCount+1}`;
    for (let i=0;i<Math.min(members, ministryCount*8);i++) data.people.find(p=>p.id===`${org.id}-p${i+1}`)!.ministryId = `${org.id}-m${i%ministryCount+1}`;
    const journeyCount = oi === 0 ? 25 : 8;
    const step: Stage[] = ["primeira-visita","contato-pendente","contato-realizado","integracao","discipulado","integrado"];
    for (let i=0;i<journeyCount;i++) {
      const id = `${org.id}-j${i+1}`, stage = step[i%step.length];
      data.journeys.push({ id, orgId: org.id, personId: `${org.id}-p${members+i+1}`, stage, leaderId: `${org.id}-p${i%12+1}`, nextAction: i%3===0 ? "Fazer contato de acolhimento" : "Convidar para próximo encontro", dueDate: date(11, i%27+1), updatedAt: date(11, i%25+1) });
      data.history.push({ id:`${id}-h1`, orgId:org.id, journeyId:id, to:stage, at:date(11,i%25+1) });
    }
    const taskCount = oi === 0 ? 30 : 10;
    for (let i=0;i<taskCount;i++) data.tasks.push({ id:`${org.id}-t${i+1}`, orgId:org.id, personId:`${org.id}-p${members+i%visitors+1}`, journeyId:`${org.id}-j${i%journeyCount+1}`, title:i%2 ? "Convidar para encontro" : "Realizar contato", ownerId:`${org.id}-p${i%12+1}`, dueDate:date(11,i%27+1), done:i%5===0 });
    const eventCount = oi===0 ? 15 : 6;
    for (let i=0;i<eventCount;i++) data.events.push({ id:`${org.id}-e${i+1}`, orgId:org.id, congregationId:`${org.id}-c${i%congCount+1}`, title:["Culto da comunidade","Encontro de líderes","Celebração","Treinamento de equipes"][i%4], type:(["culto","reunião","culto","treinamento"] as const)[i%4], date:date(i<9 ? 6+Math.floor(i/2) : 11+(i%2), i%26+1), location:"Espaço da congregação", cancelled:false });
    for (let m=6;m<=11;m++) {
      const event = data.events.find(e=>e.orgId===org.id && e.date.startsWith(`2026-${String(m).padStart(2,"0")}`));
      if (event) for(let i=0;i<Math.min(members, oi===0 ? 65+m*4 : 15+m);i++) data.attendance.push({ id:`${org.id}-a${m}-${i}`,orgId:org.id,eventId:event.id,personId:`${org.id}-p${i+1}`,date:event.date });
    }
    const templates = [["Boas-vindas","boas-vindas","Olá, {nome}! Foi uma alegria receber você na {igreja}. Se quiser conversar, estamos por aqui."],["Convite para evento","convite","Olá, {nome}! Queremos convidar você para nosso próximo encontro na {igreja}."],["Lembrete","lembrete","Olá, {nome}! Passando para lembrar do nosso encontro. Será bom ter você conosco."],["Aniversário","aniversario","Feliz aniversário, {nome}! A {igreja} deseja um dia cheio de alegria."],["Acompanhamento","acompanhamento","Olá, {nome}! Como você está? Nossa equipe está disponível para conversar."]];
    templates.forEach(([title,category,body],i)=>data.templates.push({id:`${org.id}-template${i+1}`,orgId:org.id,title,category,body}));
  }
  return data;
}
