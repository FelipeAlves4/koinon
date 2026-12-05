"use client";

import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis } from "recharts";

export type IntelligenceData = {
  summary: { requests: number; tokens: number | null; estimated_cost: string | null;
    currency: string | null; success_rate: number | null; latency_avg: number | null;
    latency_p95: number | null; tool_calls: number; errors: number;
    mock_requests: number; real_requests: number };
  daily: { day: string; requests: number; tokens: number | null;
    errors: number; latency_avg: number | null }[];
  models: { provider: string | null; model: string | null; mode: string;
    currency: string | null; requests: number; tokens: number | null;
    estimated_cost: string | null }[];
  organizations: { organization_id: string; name: string; requests: number;
    tokens: number | null; estimated_cost: string | null; currency: string | null;
    errors: number; last_activity: string | null }[];
  organization_total: number;
};

const count = new Intl.NumberFormat("pt-BR");
function metric(value: number | null, suffix = "") {
  return value === null || !Number.isFinite(value) ? "—" : `${count.format(value)}${suffix}`;
}
export function formatEstimatedCost(value: string | null, currency: string | null) {
  if (!value || !currency) return "Indisponível";
  if (!/^\d+(\.\d{1,8})?$/.test(value)) return "Indisponível";
  const [whole, decimal = ""] = value.split(".");
  const fraction = decimal.replace(/0+$/, "").padEnd(2, "0");
  return `${currency} ${count.format(BigInt(whole))},${fraction}`;
}

export function IntelligenceCharts({ data, start, end }: {
  data: IntelligenceData; start: string; end: string;
}) {
  const summary = data.summary;
  const kpis = [
    ["Requisições", metric(summary.requests)],
    ["Tokens processados", metric(summary.tokens)],
    ["Custo estimado", formatEstimatedCost(summary.estimated_cost, summary.currency)],
    ["Taxa de sucesso", metric(summary.success_rate, "%")],
    ["Latência média", metric(summary.latency_avg, " ms")],
    ["Latência p95", metric(summary.latency_p95, " ms")],
    ["Ferramentas", metric(summary.tool_calls)],
  ];
  return <>
    <p className="intelligence-period">{start} a {end} · {summary.mock_requests} mock · {
      summary.real_requests} reais · {summary.errors} erros</p>
    <section className="platform-kpis intelligence-kpis" aria-label="Indicadores de uso">
      {kpis.map(([label, value]) => <article key={label}><span>{label}</span>
        <strong className={value === "Indisponível" ? "intelligence-unavailable" : undefined}>
          {value}</strong></article>)}
    </section>
    {!summary.requests ? <section className="platform-card platform-empty">
      Nenhum uso de IA registrado no período e filtros selecionados.
    </section> : <div className="intelligence-grid">
      <section className="platform-card"><h2>Consumo ao longo do tempo</h2>
        <p>Requisições por dia. Lacunas não são tratadas como zero.</p>
        <div className="intelligence-chart" role="img" aria-label="Requisições por dia">
          <ResponsiveContainer width="100%" height="100%"><LineChart data={data.daily}>
            <CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="day"/>
            <YAxis allowDecimals={false}/><Tooltip/><Line type="monotone" dataKey="requests"
              name="Requisições" stroke="#176B59" strokeWidth={2} dot/></LineChart>
          </ResponsiveContainer>
        </div>
        <div className="table-wrap"><table className="data-table"><thead><tr><th>Dia</th>
          <th>Requisições</th><th>Tokens</th><th>Erros</th></tr></thead><tbody>
          {data.daily.map(item => <tr key={item.day}><td>{item.day}</td>
            <td>{item.requests}</td><td>{item.tokens ?? "—"}</td><td>{item.errors}</td></tr>)}
        </tbody></table></div>
      </section>
      <section className="platform-card"><h2>Requisições por modelo</h2>
        <p>Mock e provedores reais permanecem identificados.</p>
        <div className="intelligence-chart" role="img" aria-label="Requisições por modelo">
          <ResponsiveContainer width="100%" height="100%"><BarChart data={data.models}>
            <CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="model"/>
            <YAxis allowDecimals={false}/><Tooltip/><Bar dataKey="requests" name="Requisições"
              fill="#258C78"/></BarChart></ResponsiveContainer>
        </div>
        <div className="table-wrap"><table className="data-table"><thead><tr><th>Modelo</th>
          <th>Tipo</th><th>Requisições</th></tr></thead><tbody>
          {data.models.map((item, index) => <tr key={`${item.provider}-${item.model}-${index}`}>
            <td>{item.model ?? "Indisponível"}</td><td>{item.mode}</td>
            <td>{item.requests}</td></tr>)}
        </tbody></table></div>
      </section>
      <section className="platform-card"><h2>Latência e erros</h2>
        <p>Latência média observada e erros por dia; ausência de latência aparece como lacuna.</p>
        <div className="intelligence-chart" role="img" aria-label="Latência média por dia">
          <ResponsiveContainer width="100%" height="100%"><LineChart data={data.daily}>
            <CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="day"/>
            <YAxis/><Tooltip/><Line type="monotone" dataKey="latency_avg" name="Latência (ms)"
              stroke="#176B59" strokeWidth={2} dot/><Line type="monotone" dataKey="errors"
              name="Erros" stroke="#983e36" strokeWidth={2} dot/></LineChart></ResponsiveContainer>
        </div><p>Erros no período: {summary.errors}</p>
      </section>
      <section className="platform-card"><h2>Consumo por organização</h2>
        <p>Requisições das organizações exibidas nesta página da tabela.</p>
        {data.organizations.length ? <div className="intelligence-chart" role="img"
          aria-label="Requisições por organização">
          <ResponsiveContainer width="100%" height="100%"><BarChart data={data.organizations}>
            <CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="name"/>
            <YAxis allowDecimals={false}/><Tooltip/><Bar dataKey="requests" name="Requisições"
              fill="#258C78"/></BarChart></ResponsiveContainer>
        </div> : <p>Nenhuma organização no período.</p>}
      </section>
    </div>}
  </>;
}
