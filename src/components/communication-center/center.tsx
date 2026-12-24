"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { createCenterApi, messageFor, type CenterApi } from "@/lib/whatsapp-center-client";
import { useRouter } from "next/navigation";
import {
  channelStateLabels, contextualAction, currentChannel, failureText, formatWhen, isOfficial, providerLabel,
  type ActivityItem, type Channel, type Summary,
} from "@/domain/whatsapp-center";
import { Plus, MessageCircle, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { Connections } from "./connections";
import { Messages } from "./messages";
import { Activity } from "./activity";
import { EmptyConnection, type TabId } from "./shared";

export const tabs: [TabId, string][] = [["overview", "Visão geral"], ["campaigns", "Campanhas"], ["messages", "Mensagens"], ["templates", "Modelos"], ["connections", "Conexões"], ["activity", "Atividade"]];

type Props = { organizationId: string; simulationEnabled: boolean; api?: CenterApi; initialTab?: TabId; scheduleRequested?: boolean;
  campaignsContent?: ReactNode; templatesContent?: ReactNode; canCreateDrafts?: boolean };

export function CommunicationCenter({ organizationId, simulationEnabled, api: injected, initialTab = "overview", scheduleRequested = false, campaignsContent, templatesContent, canCreateDrafts = false }: Props) {
  const router = useRouter();
  const api = useMemo(() => injected ?? createCenterApi(organizationId), [injected, organizationId]);
  const [tab, setTab] = useState<TabId>(initialTab);
  const [channels, setChannels] = useState<Channel[] | null>(null);
  const [problem, setProblem] = useState<{ error: string; status: number } | null>(null);
  const apply = useCallback((result: Awaited<ReturnType<CenterApi["list"]>>) => {
    if (!result.ok) {
      if (result.error !== "aborted") setProblem({ error: result.error, status: result.status });
      return;
    }
    setProblem(null);
    setChannels(result.data.items);
  }, []);
  const reload = useCallback(async () => { apply(await api.list()); }, [api, apply]);

  useEffect(() => {
    const controller = new AbortController();
    void api.list(controller.signal).then(result => { if (!controller.signal.aborted) apply(result); });
    return () => controller.abort();
  }, [api, apply]);

  const channel = channels ? currentChannel(channels) : null;


  const retry = () => { setProblem(null); void reload(); };
  // Recurso desligado esconde a Central inteira. Falha de conexão afeta só as abas que dependem do serviço de envio;
  // Campanhas e Modelos vêm do banco e continuam utilizáveis.
  if (problem && !channels && isDisabled(problem)) return <Unavailable problem={problem} onRetry={retry} />;
  const local = tab === "campaigns" || tab === "templates";
  return <div className="cc">
    <section className="cc-launch-actions" aria-label="Ações de comunicação"><div><h2>Comunicação da comunidade</h2><p>Prepare campanhas, acompanhe mensagens e cuide da conexão com o WhatsApp.</p></div>
      {canCreateDrafts && <Button onClick={() => { setTab("campaigns"); router.push(`/area/comunicacao?org=${encodeURIComponent(organizationId)}&campaign=new`); }}><Plus size={17}/>Nova campanha</Button>}
    </section>
    <Tabs idPrefix="cc" label="Seções da Central de Comunicação" value={tab} onChange={id => setTab(id as TabId)} items={tabs.map(([id, name]) => ({ id, label: name }))} />
    <div role="tabpanel" id={`cc-panel-${tab}`} aria-labelledby={`cc-tab-${tab}`} tabIndex={0} className="cc-panel">
      {channels === null && !local ? (problem ? <Unavailable problem={problem} onRetry={retry} /> : <LoadingState />) : <>
        {!local && channel && isOfficial(channel) && !channel.simulated && <p className="cc-banner" role="note"><strong>API oficial da Meta.</strong> Os envios são reais. Texto livre só é possível dentro de 24 horas após a pessoa escrever; fora disso, use um modelo aprovado. “Aceita” não é “entregue”: o estado real vem dos recibos da Meta.</p>}
        {!local && channel?.simulated && <p className="cc-banner" role="note"><strong>Modo de demonstração.</strong> Este canal é simulado: nada é enviado de verdade por ele.</p>}
        {tab === "overview" && channels !== null && <Overview api={api} channel={channel} onGo={setTab} />}
        {tab === "campaigns" && (canCreateDrafts ? <div data-campaign-schedule-requested={scheduleRequested ? "true" : "false"}>{campaignsContent}</div> : <section className="cc-card" role="status"><h2>Campanhas</h2><p>A criação de rascunhos está disponível apenas para gestores desta organização.</p></section>)}
        {tab === "connections" && channels !== null && <Connections organizationId={organizationId} api={api} channels={channels} simulationEnabled={simulationEnabled} onChanged={reload} />}
        {tab === "messages" && channels !== null && <Messages api={api} channel={channel} simulationEnabled={simulationEnabled} onGo={setTab} />}
        {tab === "templates" && templatesContent}
        {tab === "activity" && channels !== null && <Activity api={api} channel={channel} onGo={setTab} />}
      </>}
    </div>
  </div>;
}

const isDisabled = (problem: { error: string; status: number }) => problem.status === 404 || problem.error === "module_unavailable";

function LoadingState() {
  return <div className="cc-loading" role="status" aria-label="Carregando"><Skeleton className="cc-sk-line"/><Skeleton className="cc-sk-block"/><Skeleton className="cc-sk-block"/></div>;
}

function Unavailable({ problem, onRetry }: { problem: { error: string; status: number }; onRetry: () => void }) {
  const disabled = isDisabled(problem);
  return <section className="cc-card" role="status">
    <h2>{disabled ? "Central de Comunicação indisponível" : "Não foi possível carregar a Central"}</h2>
    <p>{disabled ? "Este recurso ainda não está habilitado para a sua igreja neste ambiente. Nenhuma ação é necessária." : messageFor(problem.error)}</p>
    {!disabled && <Button variant="secondary" onClick={onRetry}>Tentar novamente</Button>}
  </section>;
}

function Overview({ api, channel, onGo }: { api: CenterApi; channel: Channel | null; onGo: (tab: TabId) => void }) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [recent, setRecent] = useState<ActivityItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const id = channel?.id;
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    void Promise.all([api.summary(id, controller.signal), api.events(id, null, null, 5, controller.signal)]).then(([s, e]) => {
      if (controller.signal.aborted) return;
      if (!s.ok || !e.ok) { setFailed(true); return; }
      setFailed(false); setSummary(s.data); setRecent(e.data.items);
    });
    return () => controller.abort();
  }, [api, id]);

  if (!channel) return <EmptyConnection onGo={onGo} />;
  const next = contextualAction(channel);
  const paused = Boolean(channel.sendingPaused);
  const goal: TabId = next.action === "send" && !paused ? "messages" : "connections";
  const note = failureText(channel);
  return <div className="cc-stack cc-overview">
    <section className="cc-card cc-connection-focus">
      <div className="cc-row">
        <div>
          <h2><MessageCircle size={22} aria-hidden="true"/>Conexão de WhatsApp</h2>
          <p className="cc-note">Provedor: {providerLabel(channel)} · Atualizada em {formatWhen(channel.lastChangeAt)}</p>
        </div>
        <div className="cc-connection-status">{channel.simulated && <span className="cc-badge cc-state-disconnected">Simulada</span>}<span className={`cc-badge cc-state-${channel.state}`}>{channelStateLabels[channel.state]}</span>{paused && <span className="cc-badge cc-state-degraded">Envios pausados</span>}</div>
      </div>
      {note && <p className="cc-alert" role="status">{note}</p>}
      <div className="cc-actions"><Button onClick={() => onGo(goal)}>{paused ? "Gerenciar conexão" : next.label}<ArrowRight size={16} aria-hidden="true"/></Button></div>
    </section>
    <section className="cc-card cc-indicators" aria-labelledby="cc-indicators">
      <h2 id="cc-indicators">Indicadores</h2>
      {failed ? <p className="cc-alert" role="alert">Não foi possível carregar os indicadores agora.</p>
        : !summary ? <Skeleton className="cc-sk-block"/>
        : summary.processed === 0 && summary.received === 0 ? <p className="cc-note">Ainda não há envios. Os indicadores aparecem aqui assim que você enviar a primeira mensagem{channel.simulated ? " simulada" : ""}.</p>
        : <dl className="cc-tiles">
          {([["Processadas", summary.processed, "neutral"], ["Entregues", summary.delivered, "success"], ["Pendentes", summary.pending, "warning"], ["Falhas", summary.failed, "danger"], ["Entrega incerta", summary.uncertain, "warning"]] as const)
            .map(([label, value, tone]) => <div key={label} data-tone={summary.simulated ? "neutral" : tone}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>}
      {summary?.simulated && <p className="cc-note">Números de demonstração, calculados apenas sobre registros simulados.</p>}
    </section>
    <section className="cc-card cc-recent" aria-labelledby="cc-recent">
      <div className="cc-row"><h2 id="cc-recent">Atividade recente</h2><Button variant="ghost" size="sm" onClick={() => onGo("activity")}>Ver tudo</Button></div>
      {recent === null && !failed ? <Skeleton className="cc-sk-block"/> : recent && recent.length === 0 ? <p className="cc-note">Nada por aqui ainda.</p>
        : <ul className="cc-list">{recent?.map(item => <li key={item.id}><span>{item.description}</span><time dateTime={item.createdAt}>{formatWhen(item.createdAt)}</time></li>)}</ul>}
    </section>
    <section className="cc-card cc-tips">
      <h2>Primeiros passos</h2>
      <ol><li>Crie a conexão e faça o pareamento.</li><li>Escolha uma pessoa que autorizou receber mensagens.</li><li>Escreva, revise e confirme o envio.</li></ol>
      <p className="cc-note">Só é possível escrever para pessoas com consentimento para a finalidade escolhida. Não há importação de contatos nem créditos nesta fase.</p>
    </section>
  </div>;
}
