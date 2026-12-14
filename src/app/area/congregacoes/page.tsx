import Link from "next/link";
import { redirect } from "next/navigation";
import { getAreaContext } from "@/lib/area-data";
import { createClient } from "@/lib/supabase/server";
import { AreaShell } from "@/components/area-shell";
import { SubmitButton } from "@/components/auth/submit-button";
import { CONGREGATION_MESSAGES } from "@/lib/congregations";
import { saveManagerCongregation, setManagerCongregationActive } from "./actions";
import "./congregations.css";
export const dynamic = "force-dynamic";
export const metadata = { title: "Congregações" };
type Church = { id: string; name: string; city: string | null; state: string | null; active: boolean };

export default async function CongregationSettings({ searchParams }: { searchParams: Promise<{ org?: string; status?: string }> }) {
  const { org, status } = await searchParams;
  const context = await getAreaContext(org);
  if (!context || !context.memberships.some(m => m.organization_id === context.organization.id && m.role === "gestor" && m.active)) redirect("/area?notice=access");
  const organizationId = context.organization.id;
  const s = await createClient();
  const { data, error } = await s.from("congregations").select("id,name,city,state,active").eq("organization_id", organizationId).order("active", { ascending: false }).order("name");
  const churches = (data ?? []) as Church[];
  const activeCount = churches.filter(c => c.active).length;
  const message = status ? CONGREGATION_MESSAGES[status] : undefined;
  const hidden = <input type="hidden" name="org" value={organizationId} />;
  return <AreaShell context={context} module="congregacoes"><div className="congregations-page">
    <header className="congregations-header"><div><h2>Congregações</h2><p>Organize as unidades da {context.organization.name} em um só lugar.</p></div><Link className="button button-secondary button-sm" href={`/area/membros?org=${organizationId}`}>Acessos de membros</Link></header>
    {!error && <div className="congregations-stats" aria-label="Resumo das congregações">{[{label:"Total de congregações",value:churches.length},{label:"Ativas",value:activeCount},{label:"Desativadas",value:churches.length-activeCount}].map(item => <div className="platform-card" key={item.label}><span>{item.label}</span><strong>{item.value}</strong></div>)}</div>}
    {message && <p role={message.tone === "alert" ? "alert" : "status"}>{message.text}</p>}
    {error && <p role="alert">Não foi possível carregar as congregações. Atualize a página.</p>}
    {!error && churches.filter(c => c.active).length === 0 && <p role="status" className="settings-callout">{churches.length === 0 ? "Sua igreja ainda não tem congregações. Cadastre a primeira abaixo: ela é necessária para aprovar o acesso de novos membros." : "Nenhuma congregação ativa. Reative uma ou cadastre uma nova para aprovar o acesso de novos membros."}</p>}
    <section className="platform-card congregations-panel"><div><h3>Nova congregação</h3><p>Adicione uma unidade à sua igreja.</p></div>
      <form action={saveManagerCongregation} className="congregations-form">{hidden}
        <div><label htmlFor="new-name">Nome</label><input className="field" id="new-name" name="name" required maxLength={160} placeholder="Ex.: Sede, Central" /></div>
        <div><label htmlFor="new-city">Cidade (opcional)</label><input className="field" id="new-city" name="city" maxLength={100} placeholder="Ex.: Marília" /></div>
        <div><label htmlFor="new-state">UF (opcional)</label><input className="field" id="new-state" name="state" maxLength={2} pattern="[A-Za-z]{2}" placeholder="SP" /></div>
        <SubmitButton pending="Salvando…" disabled={Boolean(error)}>Cadastrar congregação</SubmitButton>
      </form></section>
    <section className="platform-card congregations-panel"><div><h3>Congregações da igreja</h3><p>Desativar uma unidade preserva as pessoas e o histórico vinculados.</p></div><div className="congregations-list">
      {churches.map(c => <article key={c.id} className="congregations-item">
        <div className="congregations-item-heading"><h4>{c.name}</h4><span className={`congregations-status ${c.active ? "is-active" : "is-inactive"}`}>{c.active ? "Ativa" : "Desativada"}</span></div>
        <p>{[c.city, c.state].filter(Boolean).join(" · ") || "Localização não informada"}</p>
        <details className="congregations-edit"><summary>Editar dados</summary>
          <form action={saveManagerCongregation} style={{ display: "grid", gap: 10, maxWidth: 420 }}>{hidden}<input type="hidden" name="congregation" value={c.id} />
            <label htmlFor={`name-${c.id}`}>Nome</label><input className="field" id={`name-${c.id}`} name="name" defaultValue={c.name} required maxLength={160} />
            <label htmlFor={`city-${c.id}`}>Cidade</label><input className="field" id={`city-${c.id}`} name="city" defaultValue={c.city ?? ""} maxLength={100} />
            <label htmlFor={`state-${c.id}`}>Estado (sigla)</label><input className="field" id={`state-${c.id}`} name="state" defaultValue={c.state ?? ""} maxLength={2} pattern="[A-Za-z]{2}" />
            <SubmitButton pending="Salvando…">Salvar alterações</SubmitButton>
          </form></details>
        <form className="congregations-toggle" action={setManagerCongregationActive}>{hidden}<input type="hidden" name="congregation" value={c.id} /><input type="hidden" name="active" value={c.active ? "false" : "true"} />
          <SubmitButton pending="Aguarde…">{c.active ? "Desativar" : "Reativar"}</SubmitButton></form>
      </article>)}
      {!churches.length && !error && <p className="congregations-empty">Nenhuma congregação cadastrada. Adicione sua primeira unidade acima.</p>}</div>
    </section>
    </div></AreaShell>;
}
