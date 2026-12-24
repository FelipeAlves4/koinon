"use client";

import { EmptyState } from "@/components/ui/empty-state";
import { useCallback, useEffect, useMemo, useState } from "react";
import { messageFor, type CenterApi } from "@/lib/whatsapp-center-client";
import {
  canDisconnect, canPair, channelStateLabels, failureText, formatWhen, isLive, isOfficial, providerLabel, secondsLeft,
  type Channel, type Pairing,
} from "@/domain/whatsapp-center";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { qrSvg } from "@/components/signup-qr";
import { EvolutionTermsCard } from "./evolution-terms";

type Props = { organizationId: string; api: CenterApi; channels: Channel[]; simulationEnabled: boolean; onChanged: () => Promise<void> | void };

export function Connections({ organizationId, api, channels, simulationEnabled, onChanged }: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [pairing, setPairing] = useState<Channel | null>(null);
  const [providers, setProviders] = useState<("mock" | "cloud" | "evolution")[] | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [termsRound, setTermsRound] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void api.providers(controller.signal).then(result => {
      if (!controller.signal.aborted) setProviders(result.ok ? result.data.items.map(item => item.provider) : []);
    });
    return () => controller.abort();
  }, [api, termsRound]);

  async function run(name: string, action: () => Promise<{ ok: true } | { ok: false; error: string }>, done: string) {
    if (busy) return;
    setBusy(name); setMessage(null);
    const result = await action();
    setBusy(null);
    if (!result.ok) { setMessage({ tone: "error", text: messageFor(result.error) }); return; }
    setMessage({ tone: "ok", text: done });
    await onChanged();
  }

  return <div className="cc-stack">
    <section className="cc-card">
      <div className="cc-row">
        <div><h2>Conexões</h2><p className="cc-note">Escolha como conectar o WhatsApp da igreja. WhatsApp oficial (Meta) é pago por mensagem, direto à Meta. A Evolution é gratuita, não oficial e tem risco de bloqueio. Cada conexão guarda o próprio histórico.</p></div>
        <div className="cc-actions">
          {providers === null ? <span className="cc-note" role="status">Verificando opções…</span>
            : providers.length === 0 ? <span className="cc-note">Ainda não há uma forma de conexão liberada para a sua igreja.</span>
            : providers.map(provider => {
              const occupied = channels.some(channel => channel.provider === provider && isLive(channel));
              const label = provider === "cloud" ? "Conectar WhatsApp oficial (Meta)" : provider === "evolution" ? "Conectar Evolution" : "Criar conexão simulada";
              return <Button key={provider} disabled={occupied || busy !== null} onClick={() => run(`create-${provider}`, () => api.create(provider), "Conexão criada. Confira o estado abaixo.")}>{busy === `create-${provider}` ? "Conectando…" : label}</Button>;
            })}
        </div>
      </div>
      <p className={message?.tone === "error" ? "cc-alert" : "cc-ok"} role={message?.tone === "error" ? "alert" : "status"}>{message?.text}</p>
    </section>
    <EvolutionTermsCard organizationId={organizationId} onAccepted={() => setTermsRound(value => value + 1)}/>
    {channels.length === 0 ? <section className="cc-card" role="status"><EmptyState level={2} title="Nenhuma conexão" body="Crie a primeira conexão para começar."/></section>
      : channels.map(channel => <section className="cc-card" key={channel.id} aria-label={`Conexão ${channelStateLabels[channel.state]}`}>
        <div className="cc-row">
          <div>
            <h3>{providerLabel(channel)}</h3>
            <p className="cc-note">Atualizada em {formatWhen(channel.lastChangeAt)}</p>
          </div>
          <span className={`cc-badge cc-state-${channel.state}`}>{channelStateLabels[channel.state]}</span>
        </div>
        {channel.simulated && <p className="cc-note">Conexão de demonstração: não usa um número real.</p>}
        {channel.provider === "evolution" && <p className="cc-alert">Evolution usa um provedor não oficial baseado no WhatsApp Web. Há risco de desconexão ou bloqueio pela plataforma. Use somente com autorização e consentimento dos destinatários.</p>}
        {channel.phoneNumber && <p className="cc-note">WhatsApp conectado: <strong>+{channel.phoneNumber}</strong></p>}
        {channel.sendingPaused && <p className="cc-alert" role="status">Envios pausados. Nenhuma mensagem nova será enviada por este canal.</p>}
        {isOfficial(channel) && <p className="cc-note">Número oficial da sua igreja na Meta, configurado pela equipe Salmo23. O token nunca aparece aqui. Atualizar o estado confere a conta na Meta.</p>}
        {failureText(channel) && <p className="cc-alert" role="status">{failureText(channel)}</p>}
        <div className="cc-actions">
          <Button variant="secondary" size="sm" disabled={busy !== null} onClick={() => run(`r-${channel.id}`, () => api.refresh(channel.id), "Estado atualizado.")}>Atualizar estado</Button>
          {canPair(channel) && <Button size="sm" disabled={busy !== null} onClick={() => setPairing(channel)}>{channel.state === "disconnected" ? "Reconectar" : "Parear"}</Button>}
          {!channel.simulated && <Button variant="secondary" size="sm" disabled={busy !== null} onClick={() => run(`pause-${channel.id}`, () => api.pause(channel.id, !channel.sendingPaused), channel.sendingPaused ? "Envios retomados." : "Envios pausados.")}>{channel.sendingPaused ? "Retomar envios" : "Pausar envios"}</Button>}
          {canDisconnect(channel) && confirming !== channel.id && <Button variant="danger" size="sm" disabled={busy !== null} onClick={() => setConfirming(channel.id)}>Desconectar</Button>}
        </div>
        {confirming === channel.id && <div className="cc-confirm" role="group" aria-label="Confirmar desconexão">
          <p>Desconectar esta conexão? Novos envios ficam bloqueados até criar e parear outra. O histórico é mantido.</p>
          <Button variant="danger" size="sm" disabled={busy !== null} onClick={async () => { setConfirming(null); await run(`d-${channel.id}`, () => api.disconnect(channel.id), "Conexão desconectada."); }}>Sim, desconectar</Button>
          <Button variant="ghost" size="sm" onClick={() => setConfirming(null)}>Cancelar</Button>
        </div>}
      </section>)}
    {pairing && <PairingDialog api={api} channel={pairing} simulationEnabled={simulationEnabled} onClose={() => setPairing(null)} onChanged={onChanged} />}
  </div>;
}

export const POLL_MS = 6000;
export const MAX_POLL_MS = 5 * 60 * 1000;
export const MAX_POLL_ATTEMPTS = 50;

export function PairingDialog({ api, channel, simulationEnabled, onClose, onChanged }: {
  api: CenterApi; channel: Channel; simulationEnabled: boolean; onClose: () => void; onChanged: () => Promise<void> | void;
}) {
  const [pairing, setPairing] = useState<Pairing | null>(null);
  const [state, setState] = useState(channel.state);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [completing, setCompleting] = useState(false);
  const [round, setRound] = useState(0);
  const [pollLimitReached, setPollLimitReached] = useState(false);
  const connected = state === "connected";

  // A fresh code on open and on "Novo pareamento"; aborted if the dialog closes meanwhile.
  useEffect(() => {
    const controller = new AbortController();
    void api.pairing(channel.id, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setLoading(false);
      if (!result.ok) { setError(messageFor(result.error)); return; }
      setPairing(result.data);
    });
    return () => controller.abort();
  }, [api, channel.id, round]);

  // Controlled polling: one request at a time, stops on a terminal state, on close or after 5 minutes.
  useEffect(() => {
    let alive = true;
    const started = Date.now();
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    const tick = async () => {
      if (!alive || Date.now() - started > MAX_POLL_MS || attempts >= MAX_POLL_ATTEMPTS) {
        if (alive) setPollLimitReached(true);
        return;
      }
      attempts += 1;
      const result = await api.refresh(channel.id, controller.signal);
      if (!alive) return;
      if (result.ok) {
        setState(result.data.state);
        if (["connected", "failed", "disconnected"].includes(result.data.state)) { void onChanged(); return; }
      } else {
        setError(messageFor(result.error));
        if (result.status === 429) return;
      }
      timer = setTimeout(() => void tick(), POLL_MS);
    };
    timer = setTimeout(() => void tick(), POLL_MS);
    return () => { alive = false; controller.abort(); if (timer) clearTimeout(timer); };
  }, [api, channel.id, onChanged]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const left = secondsLeft(pairing?.expiresAt ?? null, now);
  const expired = left === 0;
  const image = useMemo(() => {
    if (!pairing || expired) return null;
    return pairing.code.startsWith("data:image/")
      ? pairing.code
      : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qrSvg(pairing.code))}`;
  }, [pairing, expired]);

  const complete = useCallback(async () => {
    setCompleting(true);
    const result = await api.simulate(channel.id, { kind: "complete_pairing" });
    setCompleting(false);
    if (!result.ok) { setError(messageFor(result.error)); return; }
    const fresh = await api.get(channel.id);
    if (fresh.ok) setState(fresh.data.state);
    await onChanged();
  }, [api, channel.id, onChanged]);

  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="cc-pairing-sheet" title="Parear conexão" description={channel.simulated ? "Demonstração simulada" : "Aponte a câmera do WhatsApp para o código"}>
      {connected ? <div className="cc-pairing" role="status">
        <p className="cc-ok">Conectado. {channel.simulated ? "Esta é uma conexão simulada: nenhum WhatsApp real foi conectado." : "A conexão está ativa."}</p>
        <div className="cc-actions"><Button onClick={onClose}>Concluir</Button></div>
      </div> : <div className="cc-pairing">
        <ol className="cc-steps"><li>Peça o código de pareamento abaixo.</li><li>No celular, abra o WhatsApp e escolha “Aparelhos conectados”.</li><li>Aguarde: esta tela atualiza sozinha quando a conexão for feita.</li></ol>
        {loading && <p role="status" className="cc-note">Gerando código…</p>}
        {error && <p className="cc-alert" role="alert">{error}</p>}
        {image && <figure className="cc-qr">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image} alt={pairing?.simulated ? "QR Code de demonstração" : "QR Code para conectar o WhatsApp"} width={200} height={200}/>
          {pairing?.simulated && <figcaption><strong>QR SIMULADO — demonstração.</strong> Este código não conecta nenhum WhatsApp real.</figcaption>}
        </figure>}
        {pairing && <p className="cc-note" aria-live="polite">{expired ? "Este QR Code expirou nesta tela. Gere um novo para continuar." : left === null ? "" : `Esta tela ocultará o QR Code em ${left}s; o WhatsApp pode invalidá-lo antes.`}</p>}
        {pollLimitReached && <p className="cc-note" role="status">A consulta automática foi pausada após 5 minutos. Feche e abra o pareamento para iniciar uma nova consulta.</p>}
        <div className="cc-actions cc-pairing-actions">
          {simulationEnabled && channel.simulated && <Button size="sm" disabled={completing || loading} onClick={() => void complete()}>{completing ? "Concluindo…" : "Concluir pareamento simulado"}</Button>}
          <Button variant="secondary" size="sm" disabled={loading} onClick={() => { setLoading(true); setError(null); setPairing(null); setRound(value => value + 1); }}>Novo QR Code</Button>
          <Button variant="ghost" size="sm" onClick={onClose}>Fechar</Button>
        </div>
        {simulationEnabled && channel.simulated && <p className="cc-note">Concluir o pareamento simulado apenas marca a conexão de demonstração como conectada; nenhum WhatsApp real é conectado.</p>}
      </div>}
    </DialogContent>
  </Dialog>;
}
