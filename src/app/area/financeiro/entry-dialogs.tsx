"use client";

import { useState, useTransition } from "react";
import { ArrowDownLeft, ArrowUpRight, Download, Pencil, Plus } from "lucide-react";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { formatBrlCents, parseBrlCents } from "@/lib/finance";
import type { FinanceCategory, FinanceHistoryRow } from "@/lib/finance-server";
import { correctEntry, saveEntry, searchContributors, voidEntry, type FinanceResult } from "./actions";
import { dayLabel } from "./finance-ui";

type Kind = "receita" | "despesa";
function editAmount(cents: string) { const value = BigInt(cents); return `${value / BigInt(100)},${String(value % BigInt(100)).padStart(2, "0")}`; }

/** Envia sem `action` no formulário: o React limpa os campos depois de uma `action`, mesmo quando falha. */
function useSubmit(action: (form: FormData) => Promise<FinanceResult>, done: (form: FormData) => void) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError("");
    start(async () => {
      try {
        const result = await action(form);
        if (result.ok) done(form); else setError(result.message);
      } catch { setError("Sem resposta do servidor. Confira o histórico antes de tentar de novo."); }
    });
  };
  return { pending, error, submit, reset: () => setError("") };
}

function ContributorPicker({ org, emptyLabel }: { org: string; emptyLabel: string }) {
  const [query, setQuery] = useState("");
  const [people, setPeople] = useState<{ id: string; name: string }[] | null>(null);
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const search = () => {
    if (query.trim().length < 2) { setMessage("Digite ao menos 2 letras do nome."); return; }
    start(async () => {
      const found = await searchContributors(org, query).catch(() => null);
      setPeople(found);
      setMessage(!found ? "Não foi possível buscar agora. Dá para registrar sem identificar."
        : found.length ? "" : "Ninguém encontrado com esse nome.");
    });
  };
  return <fieldset className="finance-contributor">
    <legend>Contribuinte (opcional)</legend>
    <div className="finance-inline">
      <input aria-label="Buscar contribuinte" value={query} maxLength={80} placeholder="Nome da pessoa"
        onChange={event => setQuery(event.target.value)}
        onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); search(); } }}/>
      <button type="button" className="finance-button-secondary" onClick={search} disabled={pending}>{pending ? "Buscando" : "Buscar"}</button>
    </div>
    {message && <p className="finance-muted" role="status">{message}</p>}
    {Boolean(people?.length) && <select name="contributor" aria-label="Contribuinte encontrado">
      <option value="">{emptyLabel}</option>{people!.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}</select>}
  </fieldset>;
}

function KindSwitch({ kind, onChange }: { kind: Kind; onChange: (kind: Kind) => void }) {
  return <fieldset className="finance-switch"><legend className="sr-only">Tipo de lançamento</legend>
    <label data-kind="receita"><input type="radio" name="kind" value="receita" checked={kind === "receita"} onChange={() => onChange("receita")}/><ArrowDownLeft size={18} aria-hidden="true"/>Entrada</label>
    <label data-kind="despesa"><input type="radio" name="kind" value="despesa" checked={kind === "despesa"} onChange={() => onChange("despesa")}/><ArrowUpRight size={18} aria-hidden="true"/>Despesa</label>
  </fieldset>;
}

function EntryFields({ org, kind, categories, entry, today }: {
  org: string; kind: Kind; categories: FinanceCategory[]; entry?: FinanceHistoryRow; today?: string;
}) {
  const options = categories.filter(item => item.kind === kind && (item.active || item.id === entry?.category_id));
  return <>
    <label className="finance-amount">Valor em reais<span><i aria-hidden="true">R$</i>
      <input name="amount" inputMode="decimal" placeholder="0,00" autoFocus={!entry} autoComplete="off" defaultValue={entry ? editAmount(entry.amount_cents) : ""} required/></span></label>
    <div className="finance-form-row">
      <label>Categoria<select key={kind} name="category" defaultValue={entry?.kind === kind ? entry.category_id : ""} required>
        <option value="">Selecione</option>{options.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label>Data<input type="date" name="date" defaultValue={entry?.occurred_on ?? today} required/></label>
    </div>
    <label>Descrição (opcional)<input name="description" maxLength={500} defaultValue={entry?.description ?? ""} placeholder={kind === "receita" ? "Ex.: Pix do culto de domingo" : "Ex.: conta de luz"}/></label>
    {kind === "receita" && <ContributorPicker org={org} emptyLabel={entry ? "Manter identificação atual" : "Não identificar"}/>}
  </>;
}

export function NewEntry({ org, categories, today }: { org: string; categories: FinanceCategory[]; today: string }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind>("receita");
  const [saved, setSaved] = useState("");
  const { pending, error, submit, reset } = useSubmit(saveEntry, form => {
    const value = formatBrlCents(parseBrlCents(String(form.get("amount"))));
    setSaved(`${form.get("kind") === "receita" ? "Entrada" : "Despesa"} de ${value} registrada em ${dayLabel(String(form.get("date")))}.`);
    setOpen(false);
  });
  return <div className="finance-new">
    <Dialog open={open} onOpenChange={next => { setOpen(next); if (next) { setSaved(""); reset(); } }}>
      <DialogTrigger asChild><button type="button" className="finance-button finance-button-new"><Plus size={18} aria-hidden="true"/>Novo lançamento</button></DialogTrigger>
      <DialogContent title="Novo lançamento" description="Escolha o tipo e informe o valor." className="finance-dialog">
        <form className="finance-form" data-kind={kind} onSubmit={submit}>
          <input type="hidden" name="org" value={org}/>
          <KindSwitch kind={kind} onChange={setKind}/>
          <EntryFields org={org} kind={kind} categories={categories} today={today}/>
          {error && <p className="finance-error" role="alert">{error}</p>}
          <button className="finance-button" disabled={pending}>{pending ? "Registrando" : kind === "receita" ? "Registrar entrada" : "Registrar despesa"}</button>
        </form>
      </DialogContent>
    </Dialog>
    {saved && <p className="finance-notice" role="status">{saved}</p>}
  </div>;
}

export function EditEntry({ org, categories, entry }: { org: string; categories: FinanceCategory[]; entry: FinanceHistoryRow }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind>(entry.kind);
  const correction = useSubmit(correctEntry, () => setOpen(false));
  const voiding = useSubmit(voidEntry, () => setOpen(false));
  const summary = `${entry.category_name}, ${formatBrlCents(entry.amount_cents)}, ${dayLabel(entry.occurred_on)}`;
  return <Dialog open={open} onOpenChange={next => { setOpen(next); if (next) { setKind(entry.kind); correction.reset(); voiding.reset(); } }}>
    <DialogTrigger asChild><button type="button" className="finance-icon-button" aria-label={`Corrigir ou anular: ${summary}`}><Pencil size={16} aria-hidden="true"/></button></DialogTrigger>
    <DialogContent title="Corrigir lançamento" description={summary} className="finance-dialog">
      <form className="finance-form" data-kind={kind} onSubmit={correction.submit}>
        <input type="hidden" name="org" value={org}/><input type="hidden" name="id" value={entry.id}/>
        <KindSwitch kind={kind} onChange={setKind}/>
        <EntryFields org={org} kind={kind} categories={categories} entry={entry}/>
        <label>Motivo da correção<input name="reason" minLength={5} maxLength={500} required/></label>
        {correction.error && <p className="finance-error" role="alert">{correction.error}</p>}
        <button className="finance-button" disabled={correction.pending}>Salvar correção</button>
      </form>
      <details className="finance-void"><summary>Anular este lançamento</summary>
        <form className="finance-form" onSubmit={voiding.submit}>
          <input type="hidden" name="org" value={org}/><input type="hidden" name="id" value={entry.id}/>
          <p className="finance-muted">Ele sai dos totais e continua no histórico como anulado.</p>
          <label>Motivo da anulação<input name="reason" minLength={5} maxLength={500} required/></label>
          {voiding.error && <p className="finance-error" role="alert">{voiding.error}</p>}
          <button className="finance-button-danger" disabled={voiding.pending}>Anular lançamento</button>
        </form>
      </details>
    </DialogContent>
  </Dialog>;
}

export function ExportEntries({ org, start, end, kind, category, nominal }: {
  org: string; start: string; end: string; kind: string; category: string; nominal: boolean;
}) {
  return <Dialog>
    <DialogTrigger asChild><button type="button" className="finance-button-secondary"><Download size={16} aria-hidden="true"/>Exportar CSV</button></DialogTrigger>
    <DialogContent title="Exportar CSV" description="Leva os lançamentos do período e dos filtros escolhidos. A finalidade fica registrada na auditoria." className="finance-dialog">
      <form className="finance-form" method="post" action="/area/financeiro/exportar">
        <input type="hidden" name="org" value={org}/><input type="hidden" name="start" value={start}/><input type="hidden" name="end" value={end}/><input type="hidden" name="kind" value={kind}/><input type="hidden" name="category" value={category}/>
        <label>Finalidade da exportação<input name="purpose" minLength={5} maxLength={300} required placeholder="Ex.: prestação de contas mensal"/></label>
        {nominal && <label className="finance-checkbox"><input type="checkbox" name="nominal"/> Incluir identificação dos contribuintes</label>}
        <button className="finance-button">Baixar CSV</button>
      </form>
    </DialogContent>
  </Dialog>;
}
