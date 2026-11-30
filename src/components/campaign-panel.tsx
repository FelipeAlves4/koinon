"use client";
import { useState } from "react";
import { useDemo } from "@/components/demo-provider";
import { Button } from "@/components/ui/button";
import { createCampaign,eligibleForContact,simulateRecipient,prepareWelcomeTasks } from "@/domain/connect";
import { isoToday } from "@/domain/logic";
export function CampaignPanel(){
 const {data,orgId,update,announce}=useDemo();
 const [name,setName]=useState(""),[body,setBody]=useState("Olá, {nome}! É uma alegria ter você conosco na {igreja}."),[date,setDate]=useState(isoToday),[segment,setSegment]=useState("visitante"),[ids,setIds]=useState<string[]>([]);
 const people=data.people.filter(p=>eligibleForContact(p,orgId)&&(segment==="all"||p.status===segment));
 const selected=people.filter(p=>ids.includes(p.id));
 const campaigns=(data.campaigns??[]).filter(c=>c.orgId===orgId);
 const org=data.organizations.find(o=>o.id===orgId);
 return <section className="panel" style={{marginTop:20}}><h2>Campanhas e automações</h2><p className="muted">Somente simulações locais. Nenhuma mensagem é enviada ou agendada externamente.</p>
 <div className="detail-grid"><div><h3>Nova campanha</h3><div className="form-field"><label htmlFor="campaign-name">Nome da campanha</label><input id="campaign-name" className="field" value={name} onChange={e=>setName(e.target.value)}/></div><div className="form-field"><label htmlFor="campaign-date">Data planejada</label><input id="campaign-date" type="date" className="field" value={date} onChange={e=>setDate(e.target.value)}/></div><div className="form-field"><label htmlFor="campaign-body">Mensagem fictícia</label><textarea id="campaign-body" className="field" rows={4} value={body} onChange={e=>setBody(e.target.value)}/></div></div>
 <div><h3>Destinatários autorizados</h3><label htmlFor="campaign-segment">Público</label><select id="campaign-segment" className="select" value={segment} onChange={e=>{setSegment(e.target.value);setIds([])}}><option value="visitante">Visitantes</option><option value="membro">Membros</option><option value="all">Todos</option></select><p className="muted">{selected.length} selecionados</p><div style={{maxHeight:240,overflowY:"auto"}}>{people.map(p=><label key={p.id} style={{display:"flex",gap:8,padding:6}}><input type="checkbox" checked={ids.includes(p.id)} onChange={e=>setIds(old=>e.target.checked?[...old,p.id]:old.filter(id=>id!==p.id))}/>{p.name}</label>)}</div></div></div>
 <div className="dialog-actions" style={{flexWrap:"wrap"}}><Button disabled={!name.trim()||!body.trim()||!date||!selected.length} onClick={()=>{update(d=>createCampaign(d,orgId,name,body,selected.map(p=>p.id),date));setName("");setIds([]);announce("Campanha demonstrativa criada.")}}>Criar campanha</Button><Button variant="secondary" onClick={()=>{update(d=>prepareWelcomeTasks(d,orgId,isoToday()));announce("Regras de boas-vindas processadas localmente.")}}>Gerar tarefas de boas-vindas</Button></div>
 {campaigns.map(c=><div key={c.id} className="settings-callout" style={{marginTop:18}}><h3>{c.title}</h3><p>{c.dueDate} · {c.recipients.filter(r=>r.status==="simulated").length}/{c.recipients.length} simulados</p>{c.recipients.map(r=>{const p=data.people.find(p=>p.id===r.personId&&p.orgId===orgId);const allowed=!!p&&eligibleForContact(p,orgId);return <div key={r.personId} className="detail-item"><b>{p?.name??"Pessoa indisponível"}</b><p>{allowed?c.body.replaceAll("{nome}",p.name).replaceAll("{igreja}",org?.name??""):"Contato indisponível ou não autorizado."}</p><Button size="sm" variant="secondary" disabled={!allowed||r.status!=="pending"||c.dueDate>isoToday()} onClick={()=>update(d=>simulateRecipient(d,orgId,c.id,r.personId,isoToday()))}>{r.status==="simulated"?"Simulado — não enviado":"Registrar simulação"}</Button></div>})}</div>)}
 </section>
}
