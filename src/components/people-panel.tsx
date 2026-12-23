"use client";

import { EmptyState } from "@/components/ui/empty-state";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { ArchiveRestore, ArrowRight, Search, UserRoundPlus } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { StateMessage } from "@/components/ui/feedback";
import { archivePerson, savePerson } from "@/app/area/pessoas/actions";
import { PeopleImport } from "@/components/people-import";
import { peopleListUrl, PEOPLE_PAGE_SIZE, type PeopleFilters } from "@/lib/people-list";

export type Person = { id: string; name: string; status: "membro" | "visitante" | "arquivado"; congregation_id: string; created_at: string };
export type PersonEdit = Person & { phone: string | null; email: string | null; birth_date?: string | null };
export type Congregation = { id: string; name: string; active: boolean };
type Metrics = { total: number | null; members: number | null; visitors: number | null; archived: number | null };
const date = new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeZone: "America/Sao_Paulo" });
const statusLabel = { membro: "Membro", visitante: "Visitante", arquivado: "Arquivada" };

export function PeoplePanel({ organizationId, people, congregations, filters, resultCount, metrics, signup, startNew = false }: { startNew?: boolean; signup?: React.ReactNode; organizationId: string; people: Person[]; congregations: Congregation[]; filters: PeopleFilters; resultCount: number; metrics: Metrics }) {
  // `?novo=visitante` (Visão geral > Novo visitante) abre direto o cadastro rápido; "Nova pessoa" abre o cadastro completo.
  const [open, setOpen] = useState(startNew);
  const [quick, setQuick] = useState(startNew);
  const createTrigger = useRef<HTMLButtonElement>(null);
  const congregationName = (id: string) => congregations.find(item => item.id === id)?.name ?? "Congregação indisponível";
  const pageCount = Math.max(1, Math.ceil(resultCount / PEOPLE_PAGE_SIZE));
  const hasFilters = Boolean(filters.q || filters.status !== "all" || filters.congregation !== "all" || filters.sort !== "recent");
  return <div className="people-v2">
    <header className="people-v2-intro"><div><span className="people-v2-eyebrow">PESSOAS · {resultCount} {resultCount === 1 ? "RESULTADO" : "RESULTADOS"}</span><h2>Relações que merecem cuidado</h2><p>Encontre alguém pelo nome e abra o perfil para continuar o cuidado.</p></div><div className="people-v2-intro-actions">{signup}<PeopleImport organizationId={organizationId} congregations={congregations}/><button ref={createTrigger} className="button button-primary button-md" type="button" onClick={() => { setQuick(false); setOpen(true); }}><UserRoundPlus size={18} aria-hidden="true"/> Nova pessoa</button></div></header>
    {!(metrics.total === 0 && !metrics.archived) && <section className="people-v2-metrics" aria-label="Indicadores de pessoas">{([ ["Pessoas", metrics.total], ["Membros", metrics.members], ["Visitantes", metrics.visitors], ["Arquivadas", metrics.archived] ] as const).map(([label, value]) => <div key={label}><span>{label}</span><strong>{value === null ? "—" : value}</strong><small>{value === null ? "Indisponível" : "Na sua igreja"}</small></div>)}</section>}
    <section className="people-v2-list" aria-labelledby="people-list-title"><div className="people-v2-list-head"><div><h3 id="people-list-title">Lista de pessoas</h3>{(resultCount > 0 || hasFilters) && <p>Mostrando {people.length ? `${(filters.page - 1) * PEOPLE_PAGE_SIZE + 1}–${(filters.page - 1) * PEOPLE_PAGE_SIZE + people.length}` : "0"} de {resultCount} registros.</p>}</div></div>
      {(people.length > 0 || hasFilters || resultCount > 0) && <form key={`${organizationId}|${filters.q}|${filters.status}|${filters.congregation}|${filters.sort}`} className="people-v2-filters" action="/area/pessoas" method="get"><input type="hidden" name="org" value={organizationId}/><label className="people-v2-search"><span>Buscar por nome</span><span className="people-v2-search-field"><Search size={17} aria-hidden="true"/><input className="field" name="q" type="search" defaultValue={filters.q} maxLength={80} placeholder="Nome da pessoa"/></span></label><label><span>Situação</span><select className="select" name="status" defaultValue={filters.status}><option value="all">Todas</option><option value="visitante">Visitantes</option><option value="membro">Membros</option><option value="arquivado">Arquivadas</option></select></label><label><span>Congregação</span><select className="select" name="congregation" defaultValue={filters.congregation}><option value="all">Todas</option>{congregations.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label><span>Ordenar</span><select className="select" name="sort" defaultValue={filters.sort}><option value="recent">Mais recentes</option><option value="name-asc">Nome A–Z</option><option value="name-desc">Nome Z–A</option></select></label><button className="button button-primary button-md" type="submit">Aplicar</button>{hasFilters && <Link className="people-v2-clear" href={`/area/pessoas?org=${encodeURIComponent(organizationId)}`}>Limpar filtros</Link>}</form>}
      {people.length ? <><div className="people-v2-table-wrap"><table className="people-v2-table"><thead><tr><th scope="col">Pessoa</th><th scope="col">Situação</th><th scope="col">Congregação</th><th scope="col">Cadastro</th><th scope="col"><span className="sr-only">Ação</span></th></tr></thead><tbody>{people.map(person => <tr key={person.id}><td data-label="Pessoa"><Link className="people-v2-name" href={`/area/pessoas/${person.id}?org=${encodeURIComponent(organizationId)}`}>{person.name}</Link></td><td data-label="Situação"><span className={`people-v2-status people-v2-status-${person.status}`}>{statusLabel[person.status]}</span></td><td data-label="Congregação">{congregationName(person.congregation_id)}</td><td data-label="Cadastro">{date.format(new Date(person.created_at))}</td><td><Link className="people-v2-profile-link" href={`/area/pessoas/${person.id}?org=${encodeURIComponent(organizationId)}`}>Ver perfil <ArrowRight size={15} aria-hidden="true"/></Link></td></tr>)}</tbody></table></div><nav className="people-v2-pages" aria-label="Paginação de pessoas"><span>Página {filters.page} de {pageCount}</span><div>{filters.page > 1 ? <Link className="button button-secondary button-sm" href={peopleListUrl(organizationId, filters, filters.page - 1)}>Anterior</Link> : <span className="people-v2-page-disabled">Anterior</span>}{filters.page < pageCount ? <Link className="button button-secondary button-sm" href={peopleListUrl(organizationId, filters, filters.page + 1)}>Próxima</Link> : <span className="people-v2-page-disabled">Próxima</span>}</div></nav></> : <div role="status">{resultCount ? <EmptyState level={4} illustration="caminho" title="Esta página não tem registros" body="Volte à página anterior."/> : hasFilters ? <EmptyState level={4} illustration="caminho" title="Ninguém encontrado" body="Revise a busca ou limpe os filtros para ver todas as pessoas." action={{ href: `/area/pessoas?org=${encodeURIComponent(organizationId)}`, label: "Limpar filtros" }}/> : <EmptyState level={4} title="Sua comunidade começa aqui" body="Cadastre a primeira pessoa. Nome e telefone já bastam."><button type="button" className="button button-secondary button-md" onClick={() => { setQuick(true); setOpen(true); }}>Cadastrar a primeira pessoa</button></EmptyState>}</div>}
    </section>
    <PersonForm open={open} onOpenChange={setOpen} quick={quick} organizationId={organizationId} congregations={congregations} restoreFocus={() => createTrigger.current?.focus()}/>
  </div>;
}

export function PersonForm({ open, onOpenChange, organizationId, congregations, person, restoreFocus, quick = false }: { quick?: boolean; open: boolean; onOpenChange: (value: boolean) => void; organizationId: string; congregations: Congregation[]; person?: PersonEdit; restoreFocus?: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [duplicate, setDuplicate] = useState<{ id: string; name: string } | null>(null);
  // Cadastro rápido: depois de salvar fica no diálogo, confirma e oferece cadastrar outro. O formulário e a ação `savePerson` são os mesmos do cadastro completo.
  const fast = quick && !person;
  const [saved, setSaved] = useState<{ id: string; name: string } | null>(null);
  const [formKey, setFormKey] = useState(0);
  const nameField = useRef<HTMLInputElement>(null);
  const sending = useRef(false);
  const submit = (form: FormData) => {
    if (sending.current) return; // evita envio duplicado (toque duplo, Enter repetido)
    sending.current = true;
    start(async () => {
      setError("");
      try {
        if (duplicate) form.set("confirmDuplicate", "true");
        const result = await savePerson(form);
        if (result.kind === "invalid") { setError(result.message); return; }
        if (result.kind === "duplicate") { setDuplicate({ id: result.id, name: result.name }); return; }
        setDuplicate(null);
        if (fast) { setSaved({ id: result.id, name: String(form.get("name") ?? "") }); router.refresh(); return; }
        onOpenChange(false);
        router.push(`/area/pessoas/${result.id}?org=${encodeURIComponent(organizationId)}&notice=${result.warning ? "birthdate" : person ? "updated" : "created"}`); router.refresh();
      } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível salvar. Tente novamente."); }
      finally { sending.current = false; }
    });
  };
  const another = () => { setSaved(null); setError(""); setDuplicate(null); setFormKey(key => key + 1); };
  const congregationSelect = <label className="form-field"><span>Congregação <b aria-hidden="true">*</b></span><select className="select" name="congregationId" required defaultValue={person?.congregation_id ?? congregations.find(item => item.active)?.id ?? ""}><option value="" disabled>Selecione</option>{congregations.filter(item => item.active || item.id === person?.congregation_id).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>;
  const statusSelect = <label className="form-field"><span>Situação <b aria-hidden="true">*</b></span><select className="select" name="status" defaultValue={person?.status ?? "visitante"}><option value="visitante">Visitante</option><option value="membro">Membro</option>{person?.status === "arquivado" && <option value="arquivado">Arquivada</option>}</select></label>;
  const emailField = <label className="form-field"><span>E-mail opcional</span><input className="field" name="email" type="email" inputMode="email" autoComplete="email" maxLength={254} defaultValue={person?.email ?? ""} onChange={() => setDuplicate(null)}/></label>;
  const phoneField = <div className="people-v2-phone"><label className="form-field"><span>Telefone opcional</span><input className="field" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="(11) 99999-9999" aria-describedby="person-phone-help" defaultValue={person?.phone ?? ""} onChange={() => setDuplicate(null)}/></label><small id="person-phone-help" className="field-help">Com DDD. Sem telefone, a pessoa não recebe mensagens.</small></div>;
  // Na edição, o campo só aparece quando a data atual foi lida; assim salvar nunca apaga o que não se viu.
  const birthField = (!person || person.birth_date !== undefined) && <label className="form-field"><span>Data de nascimento opcional</span><input className="field" name="birthDate" type="date" min="1900-01-01" defaultValue={person?.birth_date ?? ""}/></label>;
  const actions = <div className="dialog-actions"><button className="button button-secondary button-md" type="button" onClick={() => onOpenChange(false)} disabled={pending}>Cancelar</button><button className="button button-primary button-md" type="submit" disabled={pending || !congregations.some(item => item.active)} aria-busy={pending || undefined}>{pending ? "Salvando…" : duplicate ? "Cadastrar mesmo assim" : person ? "Salvar alterações" : fast ? "Cadastrar visitante" : "Cadastrar pessoa"}</button></div>;
  const notes = <>{!congregations.some(item => item.active) && <p className="people-v2-form-error" role="alert">Antes, cadastre uma congregação. <Link href={`/area/congregacoes?org=${encodeURIComponent(organizationId)}`}>Cadastrar congregação</Link></p>}{duplicate && <div className="people-v2-duplicate" role="alert"><strong>Possível cadastro existente</strong><p>Encontramos {duplicate.name} com o mesmo contato na sua igreja. <Link href={`/area/pessoas/${duplicate.id}?org=${encodeURIComponent(organizationId)}`}>Ver perfil existente</Link> ou confirme para cadastrar mesmo assim.</p></div>}{error && <p className="people-v2-form-error" role="alert">{error}</p>}</>;
  const title = person ? "Editar cadastro" : fast ? "Novo visitante" : "Cadastrar pessoa";
  const description = fast ? "Nome e telefone bastam para começar. O cadastro não autoriza mensagens." : "Só o nome e a congregação são obrigatórios. O resto pode ficar para depois.";
  return <Dialog open={open} onOpenChange={value => { if (!pending) { onOpenChange(value); setError(""); setDuplicate(null); if (!value) setSaved(null); } }}><DialogContent title={title} description={description} onOpenAutoFocus={event => { if (fast && nameField.current) { event.preventDefault(); nameField.current.focus(); } }} onCloseAutoFocus={event => { if (restoreFocus) { event.preventDefault(); restoreFocus(); } }}>{saved ? <div className="people-v2-saved"><StateMessage kind="success" title="Visitante cadastrado">{saved.name} foi cadastrado(a). Nenhuma autorização de mensagens foi registrada.</StateMessage><div className="dialog-actions"><button className="button button-secondary button-md" type="button" onClick={() => onOpenChange(false)}>Fechar</button><Link className="button button-secondary button-md" href={`/area/pessoas/${saved.id}?org=${encodeURIComponent(organizationId)}`}>Ver perfil</Link><button className="button button-primary button-md" type="button" onClick={another} autoFocus>Cadastrar outro visitante</button></div></div> : <form key={formKey} className="people-v2-form" onSubmit={event => { event.preventDefault(); submit(new FormData(event.currentTarget)); }}><input type="hidden" name="id" value={person?.id ?? ""}/><input type="hidden" name="organizationId" value={organizationId}/><label className="form-field"><span>Nome <b aria-hidden="true">*</b></span><input ref={nameField} className="field" name="name" required maxLength={160} autoComplete="name" defaultValue={person?.name ?? ""} onChange={() => setDuplicate(null)}/></label>{fast ? <>{phoneField}{congregationSelect}<details className="people-v2-more"><summary>Mais dados (opcional)</summary><div className="people-v2-more-body">{statusSelect}{emailField}</div></details></> : <><fieldset className="people-v2-group"><legend>Na igreja</legend><div className="people-v2-form-pair">{statusSelect}{congregationSelect}</div>{birthField}</fieldset><fieldset className="people-v2-group"><legend>Como falar com a pessoa</legend><div className="people-v2-form-pair">{phoneField}{emailField}</div></fieldset></>}<p className="people-v2-form-note">Cadastrar não autoriza o envio de mensagens. A autorização é registrada depois, no perfil.</p>{notes}{actions}</form>}</DialogContent></Dialog>;
}

export function ArchiveControl({ id, organizationId, archived }: { id: string; organizationId: string; archived: boolean }) {
  const router = useRouter(); const trigger = useRef<HTMLButtonElement>(null); const [open, setOpen] = useState(false); const [pending, start] = useTransition(); const [error, setError] = useState("");
  const submit = () => start(async () => { const form = new FormData(); form.set("personId", id); form.set("organizationId", organizationId); form.set("archived", String(!archived)); try { await archivePerson(form); setOpen(false); router.refresh(); } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível alterar o cadastro."); } });
  return <><button ref={trigger} className="button button-secondary button-md" type="button" onClick={() => setOpen(true)}><ArchiveRestore size={16} aria-hidden="true"/>{archived ? "Reativar" : "Arquivar"}</button><Dialog open={open} onOpenChange={setOpen}><DialogContent title={archived ? "Reativar pessoa" : "Arquivar pessoa"} description={archived ? "O perfil voltará à situação anterior." : "O perfil permanecerá no histórico e poderá ser reativado."} onCloseAutoFocus={event => { event.preventDefault(); trigger.current?.focus(); }}><p>Confirme a alteração para este cadastro.</p>{error && <p className="people-v2-form-error" role="alert">{error}</p>}<div className="dialog-actions"><button className="button button-secondary button-md" type="button" onClick={() => setOpen(false)} disabled={pending}>Cancelar</button><button className="button button-primary button-md" type="button" onClick={submit} disabled={pending}>{pending ? "Salvando…" : archived ? "Confirmar reativação" : "Confirmar arquivamento"}</button></div></DialogContent></Dialog></>;
}

export function ProfileEditControl({ person, organizationId, congregations }: { person: PersonEdit; organizationId: string; congregations: Congregation[] }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return <><button ref={trigger} className="button button-secondary button-md" type="button" onClick={() => setOpen(true)}>Editar cadastro</button><PersonForm open={open} onOpenChange={setOpen} organizationId={organizationId} congregations={congregations} person={person} restoreFocus={() => trigger.current?.focus()}/></>;
}
