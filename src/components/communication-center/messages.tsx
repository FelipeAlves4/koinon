"use client";

import { EmptyState } from "@/components/ui/empty-state";
import { useCallback, useEffect, useRef, useState } from "react";
import { isTransportFailure, messageFor, type CenterApi } from "@/lib/whatsapp-center-client";
import {
  MAX_TEMPLATE_TEXT, MAX_TEXT, canSend, createSendIntent, canSimulateReceipt, formatWhen, isOfficial, messageStateLabels,
  purposeLabels, sendFeedback, templatePreview, inboundLabel, type Channel, type ChannelMessage, type Purpose, type Recipient, type Template,
} from "@/domain/whatsapp-center";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyConnection, type TabId } from "./shared";

type Props = { api: CenterApi; channel: Channel | null; simulationEnabled: boolean; onGo: (tab: TabId) => void };

export function Messages({ api, channel, simulationEnabled, onGo }: Props) {
  const [version, setVersion] = useState(0);
  if (!channel) return <EmptyConnection onGo={onGo} />;
  return <div className="cc-stack cc-message-workspace">
    {canSend(channel)
      ? <Sender api={api} channel={channel} onSent={() => setVersion(value => value + 1)} />
      : <section className="cc-card" role="status"><h2>Enviar mensagem</h2><p>{channel.sendingPaused ? "Os envios deste canal estão pausados. Retome em Conexões quando estiver pronto." : "Para enviar, a conexão precisa estar conectada. Faça o pareamento na aba Conexões."}</p><Button variant="secondary" onClick={() => onGo("connections")}>Ir para Conexões</Button></section>}
    <History api={api} channel={channel} simulationEnabled={simulationEnabled} version={version} />
  </div>;
}

/** Official channel: approved template first; free text only for people inside the 24 h window. */
function Sender({ api, channel, onSent }: { api: CenterApi; channel: Channel; onSent: () => void }) {
  const [mode, setMode] = useState<"template" | "text">("template");
  if (!isOfficial(channel)) return <Composer api={api} channel={channel} onSent={onSent} />;
  return <div className="cc-stack">
    <div className="cc-actions" role="group" aria-label="Tipo de mensagem">
      <Button size="sm" variant={mode === "template" ? "default" : "secondary"} aria-pressed={mode === "template"} onClick={() => setMode("template")}>Modelo aprovado</Button>
      <Button size="sm" variant={mode === "text" ? "default" : "secondary"} aria-pressed={mode === "text"} onClick={() => setMode("text")}>Texto livre (janela de 24 h)</Button>
    </div>
    {mode === "template" ? <TemplateComposer api={api} channel={channel} onSent={onSent} />
      : <><p className="cc-note" role="note">Texto livre só chega a quem escreveu para o número da igreja nas últimas 24 horas. Para os demais, a Meta exige um modelo aprovado.</p><Composer api={api} channel={channel} onSent={onSent} /></>}
  </div>;
}

function TemplateComposer({ api, channel, onSent }: { api: CenterApi; channel: Channel; onSent: () => void }) {
  const [templates, setTemplates] = useState<Template[] | null>(null);
  const [templateId, setTemplateId] = useState("");
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [search, setSearch] = useState("");
  const [recipients, setRecipients] = useState<Recipient[] | null>(null);
  const [personId, setPersonId] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ tone: "ok" | "error" | "warn"; text: string } | null>(null);
  const lock = useRef(false);
  const intentRef = useRef(createSendIntent());
  const intent = intentRef.current;
  const template = templates?.find(item => item.id === templateId);

  useEffect(() => {
    const controller = new AbortController();
    void api.templates(controller.signal).then(response => {
      if (controller.signal.aborted) return;
      if (!response.ok) { setTemplates([]); setResult({ tone: "error", text: messageFor(response.error) }); return; }
      setTemplates(response.data.items);
    });
    return () => controller.abort();
  }, [api]);

  const purpose = template?.purpose;
  useEffect(() => {
    if (!purpose) return;
    let current = true;
    const timer = setTimeout(() => {
      void api.recipients(purpose, search.trim()).then(response => { if (current) setRecipients(response.ok ? response.data.items : []); });
    }, 250);
    return () => { current = false; clearTimeout(timer); };
  }, [api, purpose, search]);

  const person = recipients?.find(item => item.id === personId);
  const filled = template ? template.textPositions.every(position => (texts[String(position)] ?? "").trim().length > 0) : false;
  const ready = Boolean(template) && Boolean(personId) && filled;

  const send = useCallback(async () => {
    if (lock.current || !ready || !template) return;
    lock.current = true; setSending(true); setResult(null);
    const clean = Object.fromEntries(template.textPositions.map(position => [String(position), (texts[String(position)] ?? "").trim()]));
    const key = intent.keyFor(`${personId}|${template.id}|${JSON.stringify(clean)}`);
    const response = await api.sendTemplate(channel.id, key, { personId, templateId: template.id, texts: template.textPositions.length ? clean : undefined });
    lock.current = false; setSending(false);
    if (response.ok) {
      const feedback = sendFeedback(response.data.state, response.data.failure, "Modelo aceito pela Meta. A entrega será confirmada no histórico pelos recibos reais.");
      // A rejected send is final for this intent: the next attempt must use a new key. An uncertain one keeps it.
      if (feedback.tone !== "warn") intent.reset();
      setReviewing(false); if (feedback.tone === "ok") setTexts({});
      setResult(feedback);
      onSent();
      return;
    }
    if (isTransportFailure(response.status, response.error)) {
      setResult({ tone: "warn", text: `${messageFor(response.error)} Conferimos o histórico abaixo; se precisar, tente de novo com os mesmos dados.` });
      onSent();
      return;
    }
    intent.reset(); setReviewing(false);
    setResult({ tone: "error", text: messageFor(response.error) });
  }, [api, channel.id, intent, onSent, personId, ready, template, texts]);

  if (templates === null) return <section className="cc-card" role="status"><Skeleton className="cc-sk-block" /></section>;
  return <section className="cc-card">
    <h2>Enviar modelo aprovado</h2>
    <p className="cc-note">Envio individual, em tempo real, pela API oficial da Meta. Só modelos aprovados e cadastrados para a sua igreja aparecem aqui.</p>
    {templates.length === 0 ? <p className="cc-note" role="status">Nenhum modelo aprovado cadastrado. A equipe Salmo23 cadastra os modelos aprovados pela Meta para a sua igreja.</p>
    : <form className="cc-form" onSubmit={event => { event.preventDefault(); if (ready) setReviewing(true); }}>
      <label>Modelo
        <select className="select" value={templateId} disabled={sending} onChange={event => { setTemplateId(event.target.value); setTexts({}); setRecipients(null); setPersonId(""); setReviewing(false); }}>
          <option value="">Selecione um modelo</option>
          {templates.map(item => <option key={item.id} value={item.id}>{item.name} ({item.language})</option>)}
        </select>
      </label>
      {template && <>
        <blockquote className="cc-preview"><span className="cc-note">Modelo · {purposeLabels[template.purpose]} · campos não preenchidos</span>{templatePreview(template.body)}</blockquote>
        {template.textPositions.map(position => <label key={position}>Texto do campo [{position}]
          <input className="field" value={texts[String(position)] ?? ""} maxLength={MAX_TEMPLATE_TEXT} disabled={sending} onChange={event => { setTexts({ ...texts, [String(position)]: event.target.value }); setReviewing(false); }} />
        </label>)}
        <label>Buscar pessoa
          <input className="field" type="search" value={search} maxLength={80} onChange={event => { setSearch(event.target.value); setRecipients(null); setPersonId(""); }} placeholder="Nome" />
        </label>
        <label>Destinatário autorizado
          <select className="select" value={personId} disabled={sending || recipients === null} onChange={event => { setPersonId(event.target.value); setReviewing(false); }}>
            <option value="">{recipients === null ? "Carregando…" : "Selecione uma pessoa"}</option>
            {recipients?.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <p className="cc-note">Aparecem apenas pessoas com consentimento válido para {purposeLabels[template.purpose].toLowerCase()}, sem descadastro e com telefone válido. O telefone não é exibido.</p>
      </>}
      {!reviewing && <Button type="submit" disabled={!ready || sending}>Revisar envio</Button>}
    </form>}
    {reviewing && template && <div className="cc-confirm" role="group" aria-label="Confirmar envio">
      <p>Enviar o modelo <strong>{template.name}</strong> para <strong>{person?.name}</strong> — {purposeLabels[template.purpose]}? É um envio real e não pode ser desfeito.</p>
      <Button disabled={sending} onClick={() => void send()}>{sending ? "Enviando…" : "Confirmar envio"}</Button>
      <Button variant="ghost" size="sm" disabled={sending} onClick={() => setReviewing(false)}>Voltar</Button>
    </div>}
    {result && <p className={result.tone === "ok" ? "cc-ok" : result.tone === "warn" ? "cc-warning" : "cc-alert"} role={result.tone === "ok" ? "status" : "alert"}>{result.text}</p>}
  </section>;
}

function Composer({ api, channel, onSent }: { api: CenterApi; channel: Channel; onSent: () => void }) {
  const [purpose, setPurpose] = useState<Purpose>("comunicados");
  const [search, setSearch] = useState("");
  const [recipients, setRecipients] = useState<Recipient[] | null>(null);
  const [personId, setPersonId] = useState("");
  const [text, setText] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ tone: "ok" | "error" | "warn"; text: string } | null>(null);
  const lock = useRef(false);
  const intentRef = useRef(createSendIntent());
  const intent = intentRef.current;

  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      void api.recipients(purpose, search.trim()).then(response => {
        if (!current) return;
        setRecipients(response.ok ? response.data.items : []);
        if (!response.ok) setResult({ tone: "error", text: messageFor(response.error) });
      });
    }, 250);
    return () => { current = false; clearTimeout(timer); };
  }, [api, purpose, search]);

  const person = recipients?.find(item => item.id === personId);
  const trimmed = text.trim();
  const ready = Boolean(personId) && trimmed.length > 0 && trimmed.length <= MAX_TEXT;

  const send = useCallback(async () => {
    if (lock.current || !ready) return;       // a double click never sends twice
    lock.current = true; setSending(true); setResult(null);
    const key = intent.keyFor(`${personId}|${purpose}|${trimmed}`);
    const response = await api.send(channel.id, key, { personId, text: trimmed, purpose });
    lock.current = false; setSending(false);
    if (response.ok) {
      const feedback = sendFeedback(response.data.state, response.data.failure, channel.simulated ? "Envio simulado registrado. Nenhuma mensagem real foi enviada." : "Mensagem aceita para envio.");
      if (feedback.tone !== "warn") intent.reset();
      setReviewing(false); if (feedback.tone === "ok") setText("");
      setResult(feedback);
      onSent();
      return;
    }
    if (isTransportFailure(response.status, response.error)) {
      // The request may have arrived: keep the key so retrying cannot duplicate the send.
      setResult({ tone: "warn", text: `${messageFor(response.error)} Conferimos o histórico abaixo; se precisar, tente de novo com o mesmo texto.` });
      onSent();
      return;
    }
    intent.reset(); setReviewing(false);
    setResult({ tone: "error", text: messageFor(response.error) });
  }, [api, channel.id, channel.simulated, intent, onSent, personId, purpose, ready, trimmed]);

  return <section className="cc-card">
    <h2>Enviar mensagem</h2>
    <p className="cc-note">Envio individual para uma pessoa autorizada.{channel.simulated ? " Modo simulado: nada é enviado de verdade." : ""}</p>
    {channel.provider === "evolution" && !channel.simulated && <p className="cc-alert" role="note">Este envio será real pela Evolution, um provedor não oficial baseado no WhatsApp Web. Há risco de desconexão ou bloqueio. Envie somente para destinatário com consentimento e após conferir os dados.</p>}
    <form className="cc-form" onSubmit={event => { event.preventDefault(); if (ready) setReviewing(true); }}>
      <label>Finalidade
        <select className="select" value={purpose} disabled={sending} onChange={event => { setPurpose(event.target.value as Purpose); setRecipients(null); setPersonId(""); setReviewing(false); }}>
          {(Object.keys(purposeLabels) as Purpose[]).map(value => <option key={value} value={value}>{purposeLabels[value]}</option>)}
        </select>
      </label>
      <label>Buscar pessoa
        <input className="field" type="search" value={search} maxLength={80} onChange={event => { setSearch(event.target.value); setRecipients(null); setPersonId(""); }} placeholder="Nome" />
      </label>
      <p className="cc-note" role="status" aria-live="polite">{recipients === null ? "Buscando pessoas…" : `${recipients.length} ${recipients.length === 1 ? "pessoa elegível" : "pessoas elegíveis"} para ${purposeLabels[purpose].toLowerCase()}.`}</p>
      <label>Destinatário autorizado
        <select className="select" value={personId} disabled={sending || recipients === null} onChange={event => { setPersonId(event.target.value); setReviewing(false); }} aria-describedby="cc-recipient-help">
          <option value="">{recipients === null ? "Carregando…" : "Selecione uma pessoa"}</option>
          {recipients?.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      {person && <p className="cc-note" role="status">Para: <strong>{person.name}</strong>. Consentimento válido para {purposeLabels[purpose].toLowerCase()}; o telefone não é exibido.</p>}
      <p id="cc-recipient-help" className="cc-note">{recipients && recipients.length === 0 ? (search.trim() ? "Nenhuma pessoa encontrada com esse nome que possa receber esta finalidade. " : "Nenhuma pessoa pode receber esta finalidade agora. ") + "Para aparecer aqui, a pessoa precisa ter telefone válido com DDD, consentimento para esta finalidade e não ter pedido descadastro. Abra a ficha da pessoa em Pessoas: a seção Comunicação mostra o que falta." : "Aparecem apenas pessoas com consentimento válido para a finalidade, sem descadastro e com telefone válido."}</p>
      <label>Mensagem
        <textarea className="textarea" value={text} rows={4} maxLength={MAX_TEXT} disabled={sending} onChange={event => { setText(event.target.value); setReviewing(false); }} aria-describedby="cc-count" />
      </label>
      <p id="cc-count" className="cc-note">{text.length}/{MAX_TEXT} caracteres. O texto não é guardado no histórico; só o tamanho.</p>
      {trimmed && <blockquote className="cc-preview"><span className="cc-note">Pré-visualização{person ? ` para ${person.name}` : ""}</span><span className="cc-note cc-preview-meta">Rascunho · não enviada</span><span className="cc-preview-copy">{trimmed}</span></blockquote>}
      {!reviewing && <Button type="submit" disabled={!ready || sending}>Revisar envio</Button>}
    </form>
    {reviewing && <div className="cc-confirm" role="group" aria-label="Confirmar envio">
      <p>Enviar {channel.simulated ? "(simulado) " : ""}para <strong>{person?.name}</strong> — {purposeLabels[purpose]}? Esta ação não pode ser desfeita.</p>
      <Button disabled={sending} onClick={() => void send()}>{sending ? "Enviando…" : channel.simulated ? "Confirmar envio simulado" : "Confirmar envio"}</Button>
      <Button variant="ghost" size="sm" disabled={sending} onClick={() => setReviewing(false)}>Voltar</Button>
    </div>}
    {result && <p className={result.tone === "ok" ? "cc-ok" : result.tone === "warn" ? "cc-warning" : "cc-alert"} role={result.tone === "ok" ? "status" : "alert"}>{result.text}</p>}
  </section>;
}

function History({ api, channel, simulationEnabled, version }: { api: CenterApi; channel: Channel; simulationEnabled: boolean; version: number }) {
  const [items, setItems] = useState<ChannelMessage[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const id = channel.id;

  const apply = useCallback((result: Awaited<ReturnType<CenterApi["messages"]>>, after: string | null) => {
    if (!result.ok) { setError(messageFor(result.error)); setMore(false); return; }
    setError(null);
    setItems(current => after && current ? [...current, ...result.data.items] : result.data.items);
    setCursor(result.data.nextCursor);
    setMore(false);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void api.messages(id, null, controller.signal).then(result => { if (!controller.signal.aborted) apply(result, null); });
    return () => controller.abort();
  }, [api, id, apply, version, reload]);

  const loadMore = (after: string) => { setMore(true); void api.messages(id, after).then(result => apply(result, after)); };

  async function simulate(kind: string, messageId?: string) {
    if (busy) return;
    setBusy(`${kind}-${messageId ?? ""}`);
    const result = await api.simulate(id, { kind, messageId });
    setBusy(null);
    if (!result.ok) { setError(messageFor(result.error)); return; }
    setReload(value => value + 1);
  }

  return <section className="cc-card">
    <div className="cc-row"><h2>Histórico</h2><Button variant="ghost" size="sm" onClick={() => setReload(value => value + 1)}>Atualizar</Button></div>
    {error && <p className="cc-alert" role="alert">{error}</p>}
    {items === null && !error ? <div role="status" aria-label="Carregando"><Skeleton className="cc-sk-block"/></div>
      : items && items.length === 0 ? <div role="status"><EmptyState illustration="caminho" title="Nenhuma mensagem ainda" body="Os envios aparecem aqui com o estado de cada um."/></div>
      : <ul className="cc-messages">{items?.map(message => <li key={message.id}>
        <div className="cc-row">
          <strong>{message.direction === "inbound" ? inboundLabel(message.simulated) : message.recipient ?? "Destinatário removido"}</strong>
          <span className={`cc-badge cc-msg-${message.state}`}>{messageStateLabels[message.state]}</span>
        </div>
        <p className="cc-note">{formatWhen(message.createdAt)}{message.purpose ? ` · ${purposeLabels[message.purpose]}` : ""}{message.simulated ? " · Simulada: nenhuma mensagem real foi enviada" : ""}</p>
        <p className="cc-note">Texto não armazenado{message.length ? ` (${message.length} caracteres)` : ""}.</p>
        {message.failure && <p className="cc-alert">{message.failure}</p>}
        {message.state === "delivery_unknown" && <p className="cc-note">Não sabemos se foi entregue. Não reenvie sem conferir.</p>}
        {simulationEnabled && message.simulated && message.direction === "outbound" && canSimulateReceipt(message.state) && <div className="cc-actions cc-dev" aria-label="Painel de simulação">
          <span className="cc-note">Simulação:</span>
          {(["delivered", "read", "failed"] as const).map(kind => <Button key={kind} variant="ghost" size="sm" disabled={busy !== null} onClick={() => void simulate(kind, message.id)}>{kind === "delivered" ? "Entregue" : kind === "read" ? "Lida" : "Falha"}</Button>)}
        </div>}
      </li>)}</ul>}
    {cursor && <Button variant="secondary" size="sm" disabled={more} onClick={() => loadMore(cursor)}>{more ? "Carregando…" : "Carregar mais"}</Button>}
    {simulationEnabled && channel.simulated && channel.state === "connected" && <div className="cc-actions cc-dev"><Button variant="ghost" size="sm" disabled={busy !== null} onClick={() => void simulate("inbound")}>Simular recebimento</Button></div>}
  </section>;
}
