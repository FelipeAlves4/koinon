import Link from "next/link";
import { redirect } from "next/navigation";
import { getAreaContext } from "@/lib/area-data";
import { createClient } from "@/lib/supabase/server";
import { AreaShell } from "@/components/area-shell";
import { SubmitButton } from "@/components/auth/submit-button";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { CONGREGATION_MESSAGES } from "@/lib/congregations";
import { saveManagerCongregation, setManagerCongregationActive } from "./actions";
import "../membros/members.css";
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
  const message = status ? CONGREGATION_MESSAGES[status] : undefined;
  const hidden = <input type="hidden" name="org" value={organizationId} />;
  return <AreaShell context={context} module="congregacoes"><div style={{ display: "grid", gap: 24 }}>
    <header><h2>Congregações</h2><p>Configurações da igreja: cadastre e organize as congregações da {context.organization.name}. Desativar não apaga nada: pessoas e histórico continuam vinculados.</p></header>
    {message && <p role={message.tone === "alert" ? "alert" : "status"}>{message.text}</p>}
    {error && <p role="alert">Não foi possível carregar as congregações. Atualize a página.</p>}
    {!error && churches.filter(c => c.active).length === 0 && <p role="status" className="settings-callout">{churches.length === 0 ? "Sua igreja ainda não tem congregações. Cadastre a primeira abaixo: ela é necessária para aprovar o acesso de novos membros." : "Nenhuma congregação ativa. Reative uma ou cadastre uma nova para aprovar o acesso de novos membros."}</p>}
    <section className="platform-card"><h3>Nova congregação</h3>
      <form action={saveManagerCongregation} style={{ display: "grid", gap: 10, maxWidth: 420 }}>{hidden}
        <label htmlFor="new-name">Nome</label><input className="field" id="new-name" name="name" required maxLength={160} />
        <label htmlFor="new-city">Cidade (opcional)</label><input className="field" id="new-city" name="city" maxLength={100} />
        <label htmlFor="new-state">Estado (sigla, opcional)</label><input className="field" id="new-state" name="state" maxLength={2} pattern="[A-Za-z]{2}" />
        <SubmitButton pending="Salvando…" disabled={Boolean(error)}>Cadastrar congregação</SubmitButton>
      </form></section>
    <section className="platform-card"><h3>Congregações da igreja</h3>
      {churches.map(c => <article key={c.id} style={{ borderTop: "1px solid #dce4dc", padding: "16px 0", display: "grid", gap: 10 }}>
        <h4>{c.name} <small>{c.active ? "Ativa" : "Desativada"}</small></h4>
        {(c.city || c.state) && <p>{[c.city, c.state].filter(Boolean).join(" · ")}</p>}
        <details><summary>Editar</summary>
          <form action={saveManagerCongregation} style={{ display: "grid", gap: 10, maxWidth: 420 }}>{hidden}<input type="hidden" name="congregation" value={c.id} />
            <label htmlFor={`name-${c.id}`}>Nome</label><input className="field" id={`name-${c.id}`} name="name" defaultValue={c.name} required maxLength={160} />
            <label htmlFor={`city-${c.id}`}>Cidade</label><input className="field" id={`city-${c.id}`} name="city" defaultValue={c.city ?? ""} maxLength={100} />
            <label htmlFor={`state-${c.id}`}>Estado (sigla)</label><input className="field" id={`state-${c.id}`} name="state" defaultValue={c.state ?? ""} maxLength={2} pattern="[A-Za-z]{2}" />
            <SubmitButton pending="Salvando…">Salvar alterações</SubmitButton>
          </form></details>
        <form id={`active-${c.id}`} action={setManagerCongregationActive}>{hidden}<input type="hidden" name="congregation" value={c.id} /><input type="hidden" name="active" value={c.active ? "false" : "true"} />
          {c.active ? <ConfirmButton title="Desativar congregação?" description={`${c.name} deixa de aceitar novos cadastros. Pessoas e histórico continuam vinculados e é possível reativar.`} confirmLabel="Desativar" formId={`active-${c.id}`}>Desativar</ConfirmButton> : <SubmitButton pending="Aguarde…">Reativar</SubmitButton>}</form>
      </article>)}
      {!churches.length && !error && <p>Nenhuma congregação cadastrada.</p>}
    </section>
    <Link href={`/area/membros?org=${organizationId}`}>Voltar para acessos de membros</Link></div></AreaShell>;
}
