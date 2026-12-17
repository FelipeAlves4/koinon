import Link from "next/link";
import { SubmitButton } from "@/components/auth/submit-button";
import { saveManagerCongregation, setManagerCongregationActive } from "@/app/area/congregacoes/actions";
import type { CONGREGATION_MESSAGES } from "@/lib/congregations";

export type Church = { id: string; name: string; city: string | null; state: string | null; active: boolean };
type Props = { organizationId: string; organizationName: string; churches: Church[]; error: boolean; message?: (typeof CONGREGATION_MESSAGES)[string] };

export function CongregationsView({ organizationId, organizationName, churches, error, message }: Props) {
  const hidden = <input type="hidden" name="org" value={organizationId} />;
  const place = (id: string, church?: Church) => <div className="congregation-place">
    <label htmlFor={`city-${id}`}>Cidade (opcional)<input className="field" id={`city-${id}`} name="city" defaultValue={church?.city ?? ""} maxLength={100} /></label>
    <label htmlFor={`state-${id}`}>UF (opcional)<input className="field" id={`state-${id}`} name="state" defaultValue={church?.state ?? ""} maxLength={2} pattern="[A-Za-z]{2}" placeholder="SP" /></label>
  </div>;
  const active = churches.filter(c => c.active).length;
  return <div className="members-page">
    <header className="members-header"><h2>Congregações</h2><p>Os lugares onde a {organizationName} se reúne. Toda pessoa cadastrada pertence a um deles.</p></header>
    {message && <p role={message.tone === "alert" ? "alert" : "status"}>{message.text}</p>}
    {error && <p role="alert">Não foi possível carregar as congregações. Atualize a página.</p>}
    {!error && active === 0 && <p role="status" className="settings-callout">{churches.length === 0 ? "Comece pela primeira congregação. Se a igreja se reúne em um só lugar, pode chamar de “Sede”." : "Nenhuma congregação ativa. Reative uma ou cadastre uma nova para aprovar o acesso de novos membros."}</p>}
    <section className="platform-card"><h3>Nova congregação</h3>
      <form action={saveManagerCongregation} className="congregation-form">{hidden}
        <label htmlFor="name-new">Nome<input className="field" id="name-new" name="name" required maxLength={160} placeholder={churches.length ? "Ex.: Jardim das Flores" : "Sede"} /></label>
        {place("new")}
        <SubmitButton pending="Salvando…" disabled={error}>Cadastrar congregação</SubmitButton>
      </form></section>
    {churches.length > 0 && <section className="platform-card"><h3>Congregações da igreja</h3><p className="members-help">Desativar não apaga nada: pessoas e histórico continuam ligados a ela.</p>
      {churches.map(c => <article key={c.id} className="members-request">
        <h4>{c.name} <small>{c.active ? "Ativa" : "Desativada"}</small></h4>
        {(c.city || c.state) && <p>{[c.city, c.state].filter(Boolean).join(" · ")}</p>}
        <details className="members-more"><summary>Editar</summary>
          <form action={saveManagerCongregation} className="congregation-form">{hidden}<input type="hidden" name="congregation" value={c.id} />
            <label htmlFor={`name-${c.id}`}>Nome<input className="field" id={`name-${c.id}`} name="name" defaultValue={c.name} required maxLength={160} /></label>
            {place(c.id, c)}
            <SubmitButton pending="Salvando…">Salvar alterações</SubmitButton>
          </form></details>
        <form action={setManagerCongregationActive}>{hidden}<input type="hidden" name="congregation" value={c.id} /><input type="hidden" name="active" value={c.active ? "false" : "true"} />
          <button type="submit" className="button button-secondary button-sm">{c.active ? "Desativar" : "Reativar"}</button></form>
      </article>)}
    </section>}
    <Link href={`/area/membros?org=${organizationId}`}>Voltar para acessos de membros</Link></div>;
}
