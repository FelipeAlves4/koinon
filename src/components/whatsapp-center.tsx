"use client";

import { EmptyState } from "@/components/ui/empty-state";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import * as serverActions from "@/app/area/comunicacao/whatsapp-actions";
import { Button } from "@/components/ui/button";
import {
  connectionStateLabels, consentPurposes, exclusionLabels, hasWork, purposeLabels, statusLabels,
  type ConsentPurpose, type WhatsAppAudience, type WhatsAppCampaign, type WhatsAppChannel, type WhatsAppConnection,
  type WhatsAppMessage, type WhatsAppPreview, type WhatsAppTemplate,
} from "@/domain/whatsapp";

export type WhatsAppActions = Pick<typeof serverActions, "previewCampaign" | "createCampaign" | "cancelCampaign" | "setConnection" | "previewEvolutionCampaign" | "createEvolutionCampaign" | "setEvolutionCampaignPaused">;
export type WhatsAppPerson = { id: string; name: string; status: string };
type Props = {
  organizationId: string; connection: WhatsAppConnection | null; templates: WhatsAppTemplate[];
  campaigns: WhatsAppCampaign[]; channels: WhatsAppChannel[]; people: WhatsAppPerson[]; congregations: { id: string; name: string }[];
  actions?: WhatsAppActions;
};

const when = (value: string | null) => value
  ? new Date(value).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })
  : "—";

export function WhatsAppCenter({ actions = serverActions, ...props }: Props) {
  const router = useRouter();
  const working = props.campaigns.some(hasWork) || props.connection?.state === "pendente";
  useEffect(() => {
    if (!working) return;
    const timer = setInterval(() => router.refresh(), 10_000);
    return () => clearInterval(timer);
  }, [working, router]);
  return <div className="wa-center">
    <Connection organizationId={props.organizationId} connection={props.connection} actions={actions}/>
    {(props.connection?.state === "conectado" || props.channels.some(channel => channel.provider === "evolution" && channel.state === "connected" && !channel.sending_paused)) && <Composer {...props} actions={actions}/>}
    <WhatsAppCampaignHistory organizationId={props.organizationId} campaigns={props.campaigns} actions={actions}/>
  </div>;
}

function Connection({ organizationId, connection, actions }: { organizationId: string; connection: WhatsAppConnection | null; actions: WhatsAppActions }) {
  const [pending, start] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const run = (action: "pause" | "resume" | "check" | "disconnect") => start(async () => {
    const result = await actions.setConnection(organizationId, action);
    setError(result.ok ? "" : result.message);
    if (result.ok) setConfirming(false);
  });
  if (!connection || connection.state === "desconectado") return <section className="wa-card" aria-labelledby="wa-connection">
    <h2 id="wa-connection">WhatsApp não conectado</h2>
    <p>A equipe Salmo23 conecta o WhatsApp oficial junto com você. Você não precisa digitar nenhuma senha aqui.</p>
  </section>;
  return <section className="wa-card" aria-labelledby="wa-connection">
    <h2 id="wa-connection">Conexão: {connectionStateLabels[connection.state]}{connection.paused ? " · envios pausados" : ""}</h2>
    {connection.mocked && <p className="wa-note">Modo de demonstração: nenhuma mensagem sai para o WhatsApp.</p>}
    {connection.last_error && <p className="wa-error">Algo deu errado na conexão (código {connection.last_error}). Fale com a equipe Salmo23.</p>}
    <dl className="wa-facts">
      <div><dt>Número</dt><dd>{connection.display_phone ?? "—"}{connection.verified_name ? ` · ${connection.verified_name}` : ""}</dd></div>
      <div><dt>Conta WhatsApp Business</dt><dd>{connection.waba_id}</dd></div>
      <div><dt>ID do número</dt><dd>{connection.phone_number_id}</dd></div>
      <div><dt>Qualidade informada</dt><dd>{connection.quality_rating ?? "—"}</dd></div>
      <div><dt>Limites do Salmo23</dt><dd>{connection.per_minute_limit}/min · {connection.daily_limit}/24 h</dd></div>
      <div><dt>Última validação</dt><dd>{when(connection.last_check_at)}</dd></div>
      <div><dt>Último evento recebido</dt><dd>{when(connection.last_webhook_at)}</dd></div>
    </dl>
    <div className="wa-actions">
      <Button variant="secondary" size="sm" disabled={pending} onClick={() => run("check")}>Validar conexão</Button>
      <Button variant="secondary" size="sm" disabled={pending} onClick={() => run(connection.paused ? "resume" : "pause")}>{connection.paused ? "Retomar envios" : "Pausar envios"}</Button>
      {!confirming && <Button variant="ghost" size="sm" onClick={() => setConfirming(true)}>Desconectar</Button>}
    </div>
    {confirming && <div className="wa-confirm" role="group" aria-label="Confirmar desconexão">
      <p>Desconectar apaga a credencial guardada e cancela o que está na fila. Para voltar, o operador precisa configurar de novo.</p>
      <Button variant="danger" size="sm" disabled={pending} onClick={() => run("disconnect")}>Desconectar agora</Button>
      <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>Manter conexão</Button>
    </div>}
    {error && <p className="wa-error" role="alert">{error}</p>}
  </section>;
}

function Composer({ organizationId, templates, people, congregations, channels, connection, actions }: Props & { actions: WhatsAppActions }) {
  const evolutionChannels = channels.filter(channel => channel.provider === "evolution" && channel.state === "connected" && !channel.sending_paused && channel.connected_phone);
  const [channelId, setChannelId] = useState(connection?.state === "conectado" ? "" : evolutionChannels[0]?.id ?? "");
  const selectedChannel = evolutionChannels.find(channel => channel.id === channelId);
  const useEvolution = Boolean(selectedChannel);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"template" | "livre">(connection?.state === "conectado" ? "template" : "livre");
  const [templateId, setTemplateId] = useState("");
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [body, setBody] = useState("");
  const [purpose, setPurpose] = useState<ConsentPurpose>("acolhimento");
  const [mode, setMode] = useState<"filtro" | "pessoas">("filtro");
  const [status, setStatus] = useState<"visitante" | "membro" | "todos">("visitante");
  const [congregationIds, setCongregationIds] = useState<string[]>([]);
  const [personIds, setPersonIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [preview, setPreview] = useState<WhatsAppPreview | null>(null);
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  // One key per checked selection: a double click or retry creates one campaign.
  const requestKey = useRef("");
  const template = templates.find(item => item.id === templateId);
  const message: WhatsAppMessage = kind === "template" && !useEvolution ? { kind, templateId, texts } : { kind: "livre", purpose, body };
  const audience: WhatsAppAudience = mode === "pessoas" ? { personIds } : { status, congregationIds };
  const toggle = (list: string[], id: string) => list.includes(id) ? list.filter(item => item !== id) : [...list, id];
  const found = people.filter(person => person.name.toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR"))).slice(0, 50);
  const changed = () => { setPreview(null); setNotice(null); };

  const check = () => start(async () => {
    const result = useEvolution && selectedChannel
      ? await actions.previewEvolutionCampaign(organizationId, selectedChannel.id, message, audience)
      : await actions.previewCampaign(organizationId, message, audience);
    if (!result.ok) { setPreview(null); setNotice({ error: true, text: result.message }); return; }
    requestKey.current = crypto.randomUUID();
    setNotice(null);
    setPreview(result.data);
  });
  const confirm = () => start(async () => {
    const result = useEvolution && selectedChannel
      ? await actions.createEvolutionCampaign(organizationId, selectedChannel.id, requestKey.current, name, message, audience, preview!.eligible)
      : await actions.createCampaign(organizationId, requestKey.current, name, message, audience, preview!.eligible);
    if (!result.ok) { setNotice({ error: true, text: result.message }); return; }
    setPreview(null);
    setName("");
    setNotice({ error: false, text: "Disparo confirmado. Acompanhe o processamento no histórico." });
  });

  return <section className="wa-card" aria-labelledby="wa-compose">
    <h2 id="wa-compose">Novo disparo</h2>
    <form className="wa-form" onSubmit={event => { event.preventDefault(); check(); }} onChange={changed}>
      <label>Nome do disparo<input className="field" value={name} maxLength={100} onChange={event => setName(event.target.value)}/></label>
      <label>Canal de envio<select className="select" value={channelId} onChange={event => { setChannelId(event.target.value); changed(); }}>
        {connection?.state === "conectado" && <option value="">WhatsApp Business (Meta)</option>}
        {evolutionChannels.map(channel => <option key={channel.id} value={channel.id}>Evolution · {channel.connected_phone}</option>)}
      </select></label>
      {connection?.state !== "conectado" && evolutionChannels.length > 0 && <p className="wa-note">Canal Evolution · envio por sessão vinculada. Confira autorização e consentimento antes de disparar.</p>}
      {!useEvolution && <label>Tipo de mensagem<select className="select" value={kind} onChange={event => setKind(event.target.value as "template" | "livre")}>
        <option value="template">Modelo aprovado pela Meta</option>
        <option value="livre">Mensagem livre (só na janela de 24 horas)</option>
      </select></label>}
      {kind === "template" && !useEvolution ? <>
        <label>Modelo<select className="select" required value={templateId} onChange={event => { setTemplateId(event.target.value); setTexts({}); }}>
          <option value="">Selecione</option>
          {templates.map(item => <option key={item.id} value={item.id}>{item.name} ({item.language})</option>)}
        </select></label>
        {!templates.length && <p className="wa-note">Nenhum modelo aprovado foi registrado ainda.</p>}
        {template && <p className="wa-note">{template.category === "marketing" ? "Marketing" : "Utilidade"} · finalidade {purposeLabels[template.purpose]} · {template.body}</p>}
        {template?.variables.map((source, index) => source === "texto" &&
          <label key={index}>Texto do campo {`{{${index + 1}}}`}<input className="field" required maxLength={60} value={texts[String(index + 1)] ?? ""} onChange={event => setTexts({ ...texts, [String(index + 1)]: event.target.value })}/></label>)}
      </> : <>
        <label>Finalidade autorizada<select className="select" value={purpose} onChange={event => setPurpose(event.target.value as ConsentPurpose)}>
          {consentPurposes.map(item => <option key={item} value={item}>{purposeLabels[item]}</option>)}
        </select></label>
        <label>Mensagem<textarea className="textarea" required rows={4} maxLength={800} value={body} onChange={event => setBody(event.target.value)}/></label>
        <p className="wa-note">{useEvolution ? "Envie apenas a contatos com consentimento válido para esta finalidade." : "Chega apenas a quem escreveu para o número nas últimas 24 horas."} Campos: {"{primeiro_nome} {nome_completo} {igreja} {congregacao}"}.</p>
      </>}
      <fieldset><legend>Público</legend>
        <label className="wa-inline"><input type="radio" name="mode" checked={mode === "filtro"} onChange={() => setMode("filtro")}/>Por perfil e congregação</label>
        <label className="wa-inline"><input type="radio" name="mode" checked={mode === "pessoas"} onChange={() => setMode("pessoas")}/>Escolher pessoas (uma ou várias)</label>
        {mode === "filtro" ? <>
          <label>Perfil<select className="select" value={status} onChange={event => setStatus(event.target.value as typeof status)}>
            <option value="visitante">Visitantes</option><option value="membro">Membros</option><option value="todos">Membros e visitantes</option>
          </select></label>
          <p className="wa-note">Sem marcar congregação, entram todas.</p>
          <div className="wa-options">{congregations.map(item => <label className="wa-inline" key={item.id}><input type="checkbox" checked={congregationIds.includes(item.id)} onChange={() => setCongregationIds(toggle(congregationIds, item.id))}/>{item.name}</label>)}</div>
        </> : <>
          <label>Buscar pessoa<input className="field" type="search" value={search} onChange={event => setSearch(event.target.value)}/></label>
          <p className="wa-note">{personIds.length} selecionada(s) · limite de 500 por disparo.</p>
          <div className="wa-actions">
            <Button type="button" variant="ghost" size="sm" disabled={personIds.length >= 500 || !found.length} onClick={() => { setPersonIds(current => [...new Set([...current, ...found.map(person => person.id)])].slice(0, 500)); changed(); }}>Selecionar resultados visíveis ({found.length})</Button>
            <Button type="button" variant="ghost" size="sm" disabled={!personIds.length} onClick={() => { setPersonIds([]); changed(); }}>Limpar seleção</Button>
          </div>
          <div className="wa-options wa-people">{found.map(person => <label className="wa-inline" key={person.id}><input type="checkbox" checked={personIds.includes(person.id)} onChange={() => setPersonIds(toggle(personIds, person.id))}/>{person.name} · {person.status}</label>)}</div>
        </>}
      </fieldset>
      <Button type="submit" variant="secondary" disabled={pending}>Conferir destinatários</Button>
    </form>
    {preview && <div className="wa-preview" role="status">
      <p><b>{preview.eligible}</b> destinatário(s) elegível(is) para {purposeLabels[preview.purpose]}.</p>
      {Object.entries(preview.excluded).map(([reason, total]) => <p key={reason} className="wa-note">{exclusionLabels[reason] ?? reason}: {total}</p>)}
      {preview.sample && <figure><figcaption>Prévia com o primeiro destinatário</figcaption><blockquote>{preview.sample}</blockquote></figure>}
      <p className="wa-note">{useEvolution ? "O canal Evolution será processado em fila, com limite de cinco envios por minuto e cem por dia." : "A Meta pode cobrar por mensagem entregue, conforme a categoria e o país."}</p>
      <Button disabled={pending || preview.eligible === 0} onClick={confirm}>Confirmar disparo para {preview.eligible}</Button>
    </div>}
    {notice && <p className={notice.error ? "wa-error" : "wa-success"} role={notice.error ? "alert" : "status"}>{notice.text}</p>}
  </section>;
}

export function WhatsAppCampaignHistory({ organizationId, campaigns, actions }: { organizationId: string; campaigns: WhatsAppCampaign[]; actions: WhatsAppActions }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const router = useRouter();
  return <section className="wa-card" aria-labelledby="wa-history">
    <h2 id="wa-history">Histórico de disparos</h2>
    <div className="wa-actions"><Button variant="ghost" size="sm" onClick={() => router.refresh()}>Atualizar</Button></div>
    {error && <p className="wa-error" role="alert">{error}</p>}
    {!campaigns.length && <EmptyState illustration="caminho" title="Nenhum disparo ainda" body="Os envios feitos pela igreja aparecem aqui."/>}
    <ul className="wa-history">{campaigns.map(campaign => <li key={campaign.id}>
      <h3>{campaign.name}{campaign.mocked ? " · simulação" : ""}</h3>
      <p className="wa-note">{when(campaign.created_at)} · {campaign.author} · {campaign.provider === "evolution" ? "Evolution" : "Meta"} · {campaign.kind === "template" ? `modelo ${campaign.template_name}` : "mensagem livre"} · {purposeLabels[campaign.purpose]}{campaign.paused_at ? " · pausado" : ""}</p>
      <dl className="wa-facts">
        <div><dt>Elegíveis</dt><dd>{campaign.eligible}</dd></div>
        {statusLabels.filter(([key]) => campaign.statuses[key]).map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{campaign.statuses[key]}</dd></div>)}
      </dl>
      {campaign.provider === "evolution" && !campaign.cancelled_at && <Button variant="secondary" size="sm" disabled={pending} onClick={() => start(async () => {
        const result = await actions.setEvolutionCampaignPaused(organizationId, campaign.id, !campaign.paused_at);
        setError(result.ok ? "" : result.message);
        if (result.ok) router.refresh();
      })}>{campaign.paused_at ? "Retomar campanha" : "Pausar campanha"}</Button>}
      {Boolean(campaign.statuses.pendente) && <Button variant="secondary" size="sm" disabled={pending} onClick={() => start(async () => {
        const result = await actions.cancelCampaign(organizationId, campaign.id);
        setError(result.ok ? "" : result.message);
      })}>Cancelar não processados: {campaign.name}</Button>}
    </li>)}</ul>
  </section>;
}
