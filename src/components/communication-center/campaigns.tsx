"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { authorizeCampaignDraft, deleteCampaignDraft, reviewCampaignDraft, saveCampaignDraft, setEvolutionCampaignPaused, cancelCampaign } from "@/app/area/comunicacao/whatsapp-actions";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { campaignDraftBlockers, campaignFormSignature, campaignStepBlockers } from "@/domain/campaign-form";
import { exclusionLabels, purposeLabels, statusLabels, type ConsentPurpose, type WhatsAppCampaign, type WhatsAppChannel, type WhatsAppMessage, type WhatsAppAudience, type WhatsAppPreview, type WhatsAppTemplate } from "@/domain/whatsapp";

type Person = { id: string; name: string; status: string; congregation_id: string | null };
export type CampaignDraftView = { id: string; name: string; provider: "cloud" | "evolution"; channel_id: string | null; message: WhatsAppMessage; audience: WhatsAppAudience; scheduled_at: string | null; schedule_timezone: string | null; updated_at: string };
type Props = { organizationId: string; people: Person[]; congregations: { id: string; name: string }[]; channels: WhatsAppChannel[]; drafts: CampaignDraftView[]; campaigns: WhatsAppCampaign[]; templates: WhatsAppTemplate[]; draftsEnabled: boolean; authorizationEnabled: boolean; scheduleRequested: boolean };

const timezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Sao_Paulo";
const inputFor = (value: Date, zone: string) => {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(value);
  const part = (type: string) => parts.find(item => item.type === type)?.value ?? "00";
  return `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}`;
};
const localInput = (value: string | null, zone: string | null) => {
  if (!value) return "";
  return inputFor(new Date(value), zone || timezone());
};
const tooSoon = (iso: string) => new Date(iso).getTime() < Date.now() + 5 * 60_000;
const dateLabel = (value: string | null, zone: string | null) => value
  ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: zone || timezone() }).format(new Date(value)) + ` (${zone || timezone()})`
  : "Envio imediato após autorização";

const steps = ["Mensagem", "Destinatários", "Agendamento", "Revisão"];

export function CampaignsWorkspace(props: Props) {
  const router = useRouter();
  const [draftId, setDraftId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [provider, setProvider] = useState<"cloud" | "evolution">("evolution");
  const [channelId, setChannelId] = useState("");
  const [purpose, setPurpose] = useState<ConsentPurpose>("comunicados");
  const [body, setBody] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [templateTexts, setTemplateTexts] = useState<Record<string, string>>({});
  const [audienceKind, setAudienceKind] = useState<"people" | "filter">("people");
  const [personIds, setPersonIds] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState<"membro" | "visitante" | "todos">("todos");
  const [congregationId, setCongregationId] = useState("");
  const [search, setSearch] = useState("");
  const [scheduleMode, setScheduleMode] = useState<"immediate" | "scheduled">(props.scheduleRequested ? "scheduled" : "immediate");
  const [scheduleLocal, setScheduleLocal] = useState("");
  const [minScheduleLocal] = useState(() => inputFor(new Date(Date.now() + 5 * 60_000), timezone()));
  const [preview, setPreview] = useState<WhatsAppPreview | null>(null);
  const [reviewedDraft, setReviewedDraft] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [savedSignature, setSavedSignature] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);
  const [listNotice, setListNotice] = useState("");
  const [step, setStep] = useState(1);
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const [pending, start] = useTransition();
  const template = props.templates.find(item => item.id === templateId);
  const filteredPeople = useMemo(() => props.people.filter(person =>
    (statusFilter === "todos" || person.status === statusFilter)
      && (!congregationId || person.congregation_id === congregationId)
      && person.name.toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR"))).slice(0, 100),
  [props.people, statusFilter, congregationId, search]);
  const message: WhatsAppMessage = provider === "cloud" && templateId
    ? { kind: "template", templateId, texts: templateTexts }
    : { kind: "livre", purpose, body };
  const audience: WhatsAppAudience = audienceKind === "filter"
    ? { status: statusFilter, congregationIds: congregationId ? [congregationId] : [] }
    : { personIds };
  const signature = campaignFormSignature({ name, provider, channelId, message, audience, scheduleMode, scheduleLocal });
  // A revisão e a autorização agem sobre o rascunho salvo; com edição pendente, elas ficam indisponíveis.
  const unsaved = draftId !== null && signature !== savedSignature;
  const blockers = campaignDraftBlockers({ name, message, audience });
  const stepBlockers = step < 4 ? campaignStepBlockers(step, { name, provider, channelId, message, audience, scheduleMode, scheduleLocal }) : [];
  const reviewed = preview !== null && reviewedDraft === draftId && !unsaved;
  const goTo = (next: number) => { setStep(next); requestAnimationFrame(() => stepHeading.current?.focus()); };
  const scheduleIso = () => {
    if (scheduleMode === "immediate") return { at: null, zone: null };
    const date = new Date(scheduleLocal);
    return Number.isFinite(date.getTime()) ? { at: date.toISOString(), zone: timezone() } : null;
  };

  function reset() {
    setDraftId(null); setName(""); setProvider("evolution"); setChannelId(""); setPurpose("comunicados");
    setBody(""); setTemplateId(""); setTemplateTexts({}); setPersonIds([]); setAudienceKind("people");
    setScheduleMode("immediate"); setScheduleLocal(""); setPreview(null); setReviewedDraft(null); setConfirming(false); setSavedSignature(null); setStep(1);
  }
  function editDraft(draft: CampaignDraftView) {
    setDraftId(draft.id); setName(draft.name); setProvider(draft.provider); setChannelId(draft.channel_id || "");
    setAudienceKind("people" in draft.audience ? "people" : "filter");
    setPersonIds("personIds" in draft.audience ? draft.audience.personIds : []);
    if ("status" in draft.audience) setStatusFilter(draft.audience.status);
    if ("congregationIds" in draft.audience) setCongregationId(draft.audience.congregationIds[0] ?? "");
    if (draft.message.kind === "livre") { setPurpose(draft.message.purpose); setBody(draft.message.body); setTemplateId(""); }
    else { setTemplateId(draft.message.templateId); setTemplateTexts(draft.message.texts); }
    setScheduleMode(draft.scheduled_at ? "scheduled" : "immediate");
    setScheduleLocal(localInput(draft.scheduled_at, draft.schedule_timezone));
    setPreview(null); setReviewedDraft(null); setNotice(null); setConfirming(false); setStep(1);
    setSavedSignature(campaignFormSignature({
      name: draft.name, provider: draft.provider, channelId: draft.channel_id || "",
      message: draft.message.kind === "livre" ? { kind: "livre", purpose: draft.message.purpose, body: draft.message.body } : { kind: "template", templateId: draft.message.templateId, texts: draft.message.texts },
      audience: "personIds" in draft.audience ? { personIds: draft.audience.personIds } : { status: draft.audience.status, congregationIds: draft.audience.congregationIds.slice(0, 1) },
      scheduleMode: draft.scheduled_at ? "scheduled" : "immediate", scheduleLocal: localInput(draft.scheduled_at, draft.schedule_timezone),
    }));
    document.getElementById("campaign-composer")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  // Grava o que está na tela e devolve o id do rascunho; null quando nada foi salvo.
  async function persist(): Promise<string | null> {
    const schedule = scheduleIso();
    if (!schedule) { setNotice({ error: true, text: "Informe data e horário válidos para o agendamento." }); return null; }
    if (scheduleMode === "scheduled" && tooSoon(schedule.at!)) {
      setNotice({ error: true, text: "Agende com pelo menos cinco minutos de antecedência." }); return null;
    }
    const result = await saveCampaignDraft(props.organizationId, {
      id: draftId, name, provider, channelId: provider === "evolution" ? channelId || null : null,
      message, audience, scheduledAt: schedule.at, scheduleTimezone: schedule.zone,
    });
    if (!result.ok) { setNotice({ error: true, text: result.message }); return null; }
    setDraftId(result.data); setSavedSignature(signature); setReviewedDraft(null); setConfirming(false); setPreview(null);
    router.refresh();
    return result.data;
  }
  function save() {
    start(async () => {
      if (await persist()) setNotice({ error: false, text: "Rascunho salvo. Nenhuma mensagem foi colocada na fila." });
    });
  }
  // A revisão sempre age sobre o que foi salvo: com edição pendente, salva antes.
  function review() {
    start(async () => {
      const id = draftId && !unsaved ? draftId : await persist();
      if (!id) return;
      const result = await reviewCampaignDraft(props.organizationId, id);
      if (!result.ok) { setPreview(null); setNotice({ error: true, text: result.message }); return; }
      setPreview(result.data); setReviewedDraft(id); setConfirming(false); setNotice(null); goTo(4);
    });
  }
  function authorize() {
    if (!draftId || unsaved || reviewedDraft !== draftId || !preview) return;
    start(async () => {
      const result = await authorizeCampaignDraft(props.organizationId, draftId, preview.eligible);
      if (!result.ok) { setNotice({ error: true, text: result.message }); return; }
      setNotice({ error: false, text: result.data.state === "scheduled" ? "Campanha autorizada e agendada." : "Campanha autorizada e adicionada à fila." });
      reset(); router.refresh();
    });
  }
  return <div className="cc-stack cc-campaigns">
    <section className="cc-card cc-campaign-intro">
      <div className="cc-row"><div><h2>Campanhas</h2><p className="cc-note">Prepare, revise e acompanhe comunicações da sua igreja. Salvar um rascunho nunca coloca mensagens na fila.</p></div></div>
      <div className="cc-campaign-metrics" aria-label="Indicadores de campanhas">
        <span><b>{props.drafts.length}</b> Rascunhos</span>
        <span><b>{props.campaigns.length}</b> Campanhas no histórico</span>
        <span data-tone={props.campaigns.some(c => c.mocked) ? "neutral" : "success"}><b>{props.campaigns.reduce((n, c) => n + (c.statuses.entregue || 0), 0)}</b> Entregues{props.campaigns.some(c => c.mocked) ? " (inclui simulações)" : ""}</span>
      </div>
      {!props.authorizationEnabled && <p className="cc-banner" role="status">A autorização de disparos está desativada neste ambiente. Você pode preparar e revisar rascunhos; nenhum envio será liberado pela interface.</p>}
    </section>
    {!props.draftsEnabled && <section className="cc-card" role="status"><h2>Criação de rascunhos desativada</h2><p className="cc-note">Este ambiente ainda não libera a preparação de campanhas. O histórico continua disponível abaixo; para habilitar, fale com o suporte do Salmo23.</p></section>}
    {props.draftsEnabled && <section id="campaign-composer" className="cc-card cc-campaign-composer">
      <div className="cc-row"><div><h2>{draftId ? "Editar rascunho" : "Nova campanha"}</h2><p className="cc-note">A confirmação de envio é uma etapa separada e exige as autorizações do canal.</p></div>{draftId && <Button variant="ghost" onClick={reset}>Novo rascunho</Button>}</div>
      <ol className="cc-steps" aria-label="Etapas da campanha">{steps.map((label, index) => <li key={label}><button type="button" aria-current={step === index + 1 ? "step" : undefined} disabled={index === 3 && !reviewed && (pending || blockers.length > 0)} onClick={() => index === 3 && !reviewed ? review() : goTo(index + 1)}><span aria-hidden="true">{index + 1}</span>{label}</button></li>)}</ol>
      <div className="cc-form">
        <h3 ref={stepHeading} tabIndex={-1} className="cc-step-title">Etapa {step} de 4 · {steps[step - 1]}</h3>
        {step === 1 && <>
          <label>Nome da campanha<input className="field" value={name} minLength={3} maxLength={100} onChange={e => { setName(e.target.value); setPreview(null); }} /></label>
          <label>Provedor<select className="select" value={provider} onChange={e => { setProvider(e.target.value as "cloud" | "evolution"); setChannelId(""); setTemplateId(""); setPreview(null); }}><option value="evolution">Evolution · sessão WhatsApp</option><option value="cloud">WhatsApp oficial · Meta Cloud API</option></select></label>
          {provider === "evolution" && <label>Conexão Evolution<select className="select" value={channelId} onChange={e => { setChannelId(e.target.value); setPreview(null); }}><option value="">Sem conexão · guardar somente como rascunho</option>{props.channels.filter(c => c.provider === "evolution").map(c => <option key={c.id} value={c.id}>{c.connected_phone || "Número não informado"} · {c.state === "connected" ? "conectado" : "indisponível"}{c.sending_paused ? " · pausado" : ""}</option>)}</select></label>}
          {provider === "cloud" && <p className="cc-banner" role="note">A Meta exige modelo aprovado fora da janela de 24 horas. Texto livre é limitado a conversas recentes; a autorização ainda depende do status da conexão e do consentimento.</p>}
          {provider === "cloud" && <label>Modelo aprovado<select className="select" value={templateId} onChange={e => { setTemplateId(e.target.value); setTemplateTexts({}); setPreview(null); }}><option value="">Texto livre · janela de 24 horas</option>{props.templates.map(t => <option key={t.id} value={t.id}>{t.name} · {t.language}</option>)}</select></label>}
          {provider === "cloud" && template && <><blockquote className="cc-preview">{template.body}</blockquote>{template.variables.map((variable, i) => variable === "texto" && <label key={i}>Texto do campo {i + 1}<input className="field" maxLength={60} value={templateTexts[String(i + 1)] || ""} onChange={e => setTemplateTexts({ ...templateTexts, [String(i + 1)]: e.target.value })} /></label>)}</>}
          {!(provider === "cloud" && templateId) && <><label>Finalidade<select className="select" value={purpose} onChange={e => { setPurpose(e.target.value as ConsentPurpose); setPreview(null); }}>{Object.entries(purposeLabels).map(([id,label]) => <option key={id} value={id}>{label}</option>)}</select></label><label>Mensagem<textarea className="textarea" rows={4} maxLength={800} value={body} onChange={e => { setBody(e.target.value); setPreview(null); }} placeholder="Escreva uma mensagem clara para sua comunidade." /></label>{body.trim() && <blockquote className="cc-preview"><span className="cc-note">Prévia do rascunho · variáveis ainda não preenchidas · não enviada</span>{body}</blockquote>}</>}
        </>}
        {step === 2 && <fieldset className="cc-audience"><legend>Destinatários</legend>
          <div className="cc-actions"><Button type="button" variant={audienceKind === "people" ? "default" : "secondary"} aria-pressed={audienceKind === "people"} onClick={() => { setAudienceKind("people"); setPreview(null); }}>Escolher pessoas</Button><Button type="button" variant={audienceKind === "filter" ? "default" : "secondary"} aria-pressed={audienceKind === "filter"} onClick={() => { setAudienceKind("filter"); setPersonIds([]); setPreview(null); }}>Selecionar todos os elegíveis por filtro</Button></div>
          <label>Buscar pessoas<input className="field" type="search" maxLength={80} value={search} onChange={e => setSearch(e.target.value)} placeholder="Nome" /></label>
          <div className="cc-filter-grid"><label>Perfil<select className="select" value={statusFilter} onChange={e => { setStatusFilter(e.target.value as typeof statusFilter); setPreview(null); }}><option value="todos">Membros e visitantes</option><option value="membro">Membros</option><option value="visitante">Visitantes</option></select></label><label>Congregação<select className="select" value={congregationId} onChange={e => { setCongregationId(e.target.value); setPreview(null); }}><option value="">Todas as congregações</option>{props.congregations.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label></div>
          {audienceKind === "people" && <><p className="cc-note">{personIds.length} selecionada(s). A elegibilidade final é conferida novamente no servidor.</p><div className="cc-actions"><Button type="button" size="sm" variant="ghost" disabled={!filteredPeople.length} onClick={() => { setPersonIds([...new Set([...personIds, ...filteredPeople.map(p => p.id)])].slice(0,500)); setPreview(null); }}>Selecionar resultados visíveis ({filteredPeople.length})</Button><Button type="button" size="sm" variant="ghost" disabled={!personIds.length} onClick={() => { setPersonIds([]); setPreview(null); }}>Limpar seleção</Button></div><div className="cc-recipient-list">{filteredPeople.map(p => <label key={p.id}><input type="checkbox" checked={personIds.includes(p.id)} onChange={e => { setPersonIds(e.target.checked ? [...personIds,p.id].slice(0,500) : personIds.filter(id => id !== p.id)); setPreview(null); }} />{p.name}<small>{p.status}</small></label>)}{!filteredPeople.length && <p className="cc-note">Nenhuma pessoa corresponde aos filtros.</p>}</div></>}
        </fieldset>}
        {step === 3 && <fieldset className="cc-audience"><legend>Quando enviar</legend><div className="cc-actions"><Button type="button" variant={scheduleMode === "immediate" ? "default" : "secondary"} aria-pressed={scheduleMode === "immediate"} onClick={() => { setScheduleMode("immediate"); setScheduleLocal(""); }}>Imediatamente após autorização</Button><Button type="button" variant={scheduleMode === "scheduled" ? "default" : "secondary"} aria-pressed={scheduleMode === "scheduled"} onClick={() => setScheduleMode("scheduled")}>Agendar</Button></div>{scheduleMode === "scheduled" && <label>Data e horário · {timezone()}<input className="field" type="datetime-local" value={scheduleLocal} min={minScheduleLocal} onChange={e => { setScheduleLocal(e.target.value); setPreview(null); }} /></label>}</fieldset>}
        {step === 4 && <>
          <dl className="cc-summary"><div><dt>Campanha</dt><dd>{name}</dd></div><div><dt>Mensagem</dt><dd>{provider === "cloud" && templateId ? template?.name ?? "Modelo aprovado" : body}</dd></div></dl>
          {reviewed && preview && <section className="cc-review" aria-label="Revisão da campanha"><h3>Revise antes de autorizar</h3><p><b>{preview.eligible}</b> destinatário(s) elegível(is) para {purposeLabels[preview.purpose]}.</p>{Object.entries(preview.excluded).map(([reason,total]) => <p className="cc-note" key={reason}>{exclusionLabels[reason] || reason}: {total}</p>)}{preview.sample && <blockquote className="cc-preview">{preview.sample}</blockquote>}<p>Provedor: {provider === "evolution" ? "Evolution" : "WhatsApp oficial (Meta)"} · {scheduleMode === "scheduled" ? `Agendada para ${new Date(scheduleLocal).toLocaleString("pt-BR")} (${timezone()})` : "Envio imediato"}</p>{props.authorizationEnabled ? <div className="cc-actions">{!confirming ? <Button disabled={pending || preview.eligible < 1} onClick={() => setConfirming(true)}>{scheduleMode === "scheduled" ? "Confirmar agendamento" : "Confirmar e enviar"}</Button> : <><p role="alert">Ao confirmar, os itens elegíveis poderão ser processados. Consentimento, conexão, liberação da igreja e limites serão verificados novamente.</p><Button disabled={pending || preview.eligible < 1} onClick={authorize}>Confirmar operação</Button><Button variant="secondary" onClick={() => setConfirming(false)}>Voltar à revisão</Button></>}</div> : <p className="cc-banner" role="status">Envio bloqueado: a autorização operacional está desligada. O rascunho permanece salvo.</p>}</section>}
          {!reviewed && <p className="cc-note" role="status">Revise os destinatários para ver quem receberá a mensagem.</p>}
        </>}
        {stepBlockers.length > 0 && <p className="cc-note">Para avançar, falta: {stepBlockers.join(", ")}.</p>}
        <div className="cc-actions cc-step-actions">
          {step > 1 && <Button type="button" variant="ghost" onClick={() => goTo(step - 1)}>Voltar</Button>}
          {step < 4 && blockers.length === 0 && <Button type="button" variant="secondary" onClick={save} disabled={pending}>Salvar rascunho</Button>}
          {step < 3 && <Button type="button" onClick={() => goTo(step + 1)} disabled={stepBlockers.length > 0}>Avançar</Button>}
          {(step === 3 || (step === 4 && !reviewed)) && <Button type="button" onClick={review} disabled={pending || blockers.length > 0 || stepBlockers.length > 0}>Revisar destinatários</Button>}
        </div>
        {unsaved && step < 4 && <p className="cc-note" role="status">Há alterações não salvas. A revisão salva o rascunho antes de conferir os destinatários.</p>}
      </div>
      {notice && <p className={notice.error ? "cc-alert" : "cc-ok"} role={notice.error ? "alert" : "status"}>{notice.text}</p>}
    </section>}
    <section className="cc-card"><div className="cc-row"><h2>Rascunhos</h2><span className="cc-note">Somente gestores desta organização</span></div>{listNotice && <p className="cc-alert" role="alert">{listNotice}</p>}{!props.drafts.length ? <p className="cc-note">Rascunhos aparecerão aqui. Eles não geram itens na fila até uma revisão e confirmação autorizada.</p> : <ul className="cc-list">{props.drafts.map(d => <li key={d.id}><div><b>{d.name}</b><p className="cc-note">{d.provider === "evolution" ? "Evolution" : "Meta Cloud API"} · {dateLabel(d.scheduled_at,d.schedule_timezone)} · Atualizado {dateLabel(d.updated_at, null)}</p></div><div className="cc-actions"><Button size="sm" variant="secondary" onClick={() => editDraft(d)}>Editar</Button><ConfirmButton variant="ghost" disabled={pending} title="Excluir rascunho?" description={`“${d.name}” será apagado e não poderá ser recuperado.`} confirmLabel="Excluir" onConfirm={() => start(async () => { const result = await deleteCampaignDraft(props.organizationId,d.id); if (!result.ok) { setListNotice(result.message); return; } setListNotice(""); if (draftId === d.id) reset(); router.refresh(); })}>Excluir rascunho</ConfirmButton></div></li>)}</ul>}</section>
    <CampaignHistory organizationId={props.organizationId} campaigns={props.campaigns} />
  </div>;
}

function CampaignHistory({ organizationId, campaigns }: { organizationId: string; campaigns: WhatsAppCampaign[] }) {
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState("");
  const lifecycle: Record<string, string> = { scheduled: "Agendada", processing: "Processando", paused: "Pausada", cancelled: "Cancelada", completed: "Concluída" };
  return <section className="cc-card"><div className="cc-row"><h2>Histórico e resultados</h2><span className="cc-badge">{campaigns.length} campanha(s)</span></div>{notice && <p role="status" className="cc-note">{notice}</p>}{!campaigns.length ? <p className="cc-note">Campanhas autorizadas e resultados de entrega aparecerão aqui.</p> : <ul className="cc-campaign-history">{campaigns.map(c => <li key={c.id}><header><div><h3>{c.name}</h3><p className="cc-note">{c.provider === "evolution" ? "Evolution" : "WhatsApp oficial (Meta)"} · {dateLabel(c.scheduled_at || c.created_at,c.schedule_timezone || null)} · {c.eligible} destinatário(s){c.mocked ? " · Simulada" : ""}</p></div><span className="cc-badge">{lifecycle[c.lifecycle_state ?? ""] || (c.cancelled_at ? "Cancelada" : c.paused_at ? "Pausada" : c.statuses.processando ? "Processando" : c.statuses.pendente ? "Na fila" : "Concluída")}</span></header><dl className="cc-tiles">{statusLabels.filter(([key]) => c.statuses[key]).map(([key,label]) => <div key={key} data-tone={c.mocked ? "neutral" : ["entregue", "lida"].includes(key) ? "success" : key === "falhou" ? "danger" : ["pendente", "processando", "resultado_incerto"].includes(key) ? "warning" : "neutral"}><dt>{label}</dt><dd>{c.statuses[key]}</dd></div>)}</dl><div className="cc-actions">{c.provider === "evolution" && !c.cancelled_at && <Button size="sm" variant="secondary" disabled={pending} onClick={() => start(async () => { const result=await setEvolutionCampaignPaused(organizationId,c.id,!c.paused_at); setNotice(result.ok ? (c.paused_at ? "Campanha retomada." : "Campanha pausada.") : result.message); if(result.ok) location.reload(); })}>{c.paused_at ? "Retomar" : "Pausar"}</Button>}{Boolean(c.statuses.pendente) && <ConfirmButton variant="ghost" disabled={pending} title="Cancelar itens pendentes?" description={`${c.statuses.pendente} mensagem(ns) de “${c.name}” ainda não processada(s) deixarão de ser enviadas. Não é possível retomar.`} confirmLabel="Cancelar envios" onConfirm={() => start(async () => { const result=await cancelCampaign(organizationId,c.id); setNotice(result.ok ? "Itens ainda não processados foram cancelados." : result.message); if(result.ok) location.reload(); })}>Cancelar itens pendentes</ConfirmButton>}</div></li>)}</ul>}</section>;
}
