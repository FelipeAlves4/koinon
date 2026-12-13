import Link from "next/link";
import { PlatformShell } from "@/components/platform-console";
import { IntelligenceCharts, type IntelligenceData } from "@/components/intelligence-charts";
import { requirePlatformAdministrator } from "@/lib/area-data";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type Filters = { start?: string; end?: string; organization?: string; provider?: string;
  model?: string; status?: string; page?: string };
const iso = /^\d{4}-\d{2}-\d{2}$/;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const statuses = new Set(["success", "error", "timeout", "forbidden"]);

function validDate(value: string | undefined, fallback: string) {
  return value && iso.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
    ? value : fallback;
}

export default async function IntelligencePage({ searchParams }: {
  searchParams: Promise<Filters>;
}) {
  const administrator=await requirePlatformAdministrator();
  const query = await searchParams;
  const today = new Date();
  const end = validDate(query.end, today.toISOString().slice(0, 10));
  const startDefault = new Date(today.getTime() - 29 * 86_400_000).toISOString().slice(0, 10);
  const start = validDate(query.start, startDefault);
  const page = Math.max(1, Math.min(10_000, Number.parseInt(query.page ?? "1", 10) || 1));
  const organization = query.organization && uuid.test(query.organization) ? query.organization : null;
  const provider = query.provider?.trim().slice(0, 80) || null;
  const model = query.model?.trim().slice(0, 120) || null;
  const status = query.status && statuses.has(query.status) ? query.status : null;
  const client = await createClient();
  const [metrics, organizations] = await Promise.all([
    client.rpc("platform_ai_usage_dashboard", {
      p_start: start, p_end: end, p_organization_id: organization,
      p_provider: provider, p_model: model, p_status: status, p_page: page,
    }),
    client.from("organizations").select("id,name").order("name").limit(500),
  ]);
  const values = !metrics.error && metrics.data && typeof metrics.data === "object"
    ? metrics.data as unknown as IntelligenceData : null;
  const options = (organizations.data ?? []) as { id: string; name: string }[];
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ start, end, organization, provider, model, status })) {
    if (value) params.set(key, value);
  }
  const previous = new URLSearchParams(params); previous.set("page", String(page - 1));
  const next = new URLSearchParams(params); next.set("page", String(page + 1));
  return <PlatformShell userEmail={administrator.email} active="intelligence">
    <header className="platform-header"><div><span>INTELIGÊNCIA · ADMINISTRAÇÃO</span>
      <h1>Uso de IA</h1><p>Consumo registrado pelo gateway. Estimativas não representam cobrança.</p>
    </div></header>
    <form className="platform-card intelligence-filters" method="get" aria-label="Filtros de uso de IA">
      <label>De<input className="field" name="start" type="date" defaultValue={start}/></label>
      <label>Até<input className="field" name="end" type="date" defaultValue={end}/></label>
      <label>Organização<select className="select" name="organization" defaultValue={organization ?? ""}>
        <option value="">Todas</option>{options.map(item =>
          <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label>Provedor<input className="field" name="provider" maxLength={80}
        defaultValue={provider ?? ""} placeholder="Todos"/></label>
      <label>Modelo<input className="field" name="model" maxLength={120}
        defaultValue={model ?? ""} placeholder="Todos"/></label>
      <label>Status<select className="select" name="status" defaultValue={status ?? ""}>
        <option value="">Todos</option><option value="success">Sucesso</option>
        <option value="error">Erro</option><option value="timeout">Timeout</option>
        <option value="forbidden">Não autorizado</option></select></label>
      <button className="button button-primary button-md" type="submit">Aplicar filtros</button>
    </form>
    {!values ? <section className="platform-card" role="alert">
      Métricas indisponíveis. Tente novamente em alguns minutos.
    </section> : <>
      <IntelligenceCharts data={values} start={start} end={end}/>
      <section className="platform-card"><h2>Organizações</h2>
        <p>Consumo por organização no período selecionado.</p>
        {!values.organizations.length ? <div className="platform-empty">Nenhum registro no período.</div> :
          <div className="table-wrap"><table className="data-table platform-table">
            <thead><tr><th>Organização</th><th>Requisições</th><th>Tokens</th>
              <th>Custo estimado</th><th>Erros</th><th>Última atividade</th></tr></thead>
            <tbody>{values.organizations.map(item => <tr key={item.organization_id}>
              <td>{item.name}</td><td>{item.requests}</td><td>{item.tokens ?? "—"}</td>
              <td>{item.estimated_cost === null ? "Indisponível" :
                `${item.currency ?? ""} ${item.estimated_cost}`}</td>
              <td>{item.errors}</td><td>{item.last_activity ?
                new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" })
                  .format(new Date(item.last_activity)) : "—"}</td>
            </tr>)}</tbody></table></div>}
        <footer className="platform-pagination"><span>Página {page} de {
          Math.max(1, Math.ceil(values.organization_total / 10))}</span>
          {page > 1 && <Link className="button button-secondary button-sm"
            href={`/platform/intelligence?${previous}`}>Anterior</Link>}
          {page * 10 < values.organization_total && <Link className="button button-secondary button-sm"
            href={`/platform/intelligence?${next}`}>Próxima</Link>}
        </footer>
      </section>
    </>}
  </PlatformShell>;
}
