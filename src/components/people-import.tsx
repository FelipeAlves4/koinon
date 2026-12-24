"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Upload } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { findExistingContacts, importPeople } from "@/app/area/pessoas/import-actions";
import { buildRows, decodeCsv, markDuplicates, parseCsv, rejectedCsv, rowsToSend, suggestMapping, MAX_IMPORT_ROWS, TEMPLATE_CSV,
  type Field, type Mapping, type RowResult } from "@/lib/people-import";
import { optionalPhone } from "@/lib/phone";
import type { Congregation } from "./people-panel";

const fields: [Field, string][] = [["name", "Nome"], ["phone", "Telefone"], ["email", "E-mail"], ["status", "Situação"],
  ["congregation", "Congregação"], ["birthDate", "Data de nascimento"], ["optOut", "Autorização de WhatsApp"]];
const shown = 50;
type Done = { imported: number; skipped: { line: number; reason: "duplicate" | "invalid" }[] };

function download(name: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: name });
  link.click();
  URL.revokeObjectURL(url);
}

async function readFile(file: File): Promise<unknown[][]> {
  if (file.size > 5 * 1024 * 1024) throw new Error("O arquivo passa de 5 MB");
  if (/\.csv$/i.test(file.name)) return parseCsv(decodeCsv(new Uint8Array(await file.arrayBuffer())));
  if (!/\.xlsx$/i.test(file.name)) throw new Error("Use um arquivo .xlsx ou .csv");
  try {
    const { readSheet } = await import("read-excel-file/browser");
    return await readSheet(file);
  } catch { throw new Error("Não foi possível ler esta planilha. Salve como CSV e tente novamente."); }
}

export function PeopleImport({ organizationId, congregations, actions = { findExistingContacts, importPeople } }:
  { organizationId: string; congregations: Congregation[]; actions?: { findExistingContacts: typeof findExistingContacts; importPeople: typeof importPeople } }) {
  const router = useRouter();
  const trigger = useRef<HTMLButtonElement>(null);
  const sending = useRef(false);
  const active = congregations.filter(item => item.active);
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [fileName, setFileName] = useState("");
  const [cells, setCells] = useState<unknown[][] | null>(null);
  const [mapping, setMapping] = useState<Mapping>({});
  const [status, setStatus] = useState<"membro" | "visitante">("membro");
  const [congregationId, setCongregationId] = useState(active[0]?.id ?? "");
  const [consent, setConsent] = useState(true);
  // O mesmo identificador acompanha a prévia: reenviar depois de uma falha não cadastra duas vezes.
  const [preview, setPreview] = useState<{ importId: string; rows: RowResult[] } | null>(null);
  const [confirmed, setConfirmed] = useState<Set<number>>(new Set());
  const [done, setDone] = useState<Done | null>(null);
  const [declined, setDeclined] = useState<Set<number>>(new Set());
  const [search, setSearch] = useState("");
  // Sem resposta clara do servidor o lote pode já ter sido gravado: só se reenvia igual, com o mesmo identificador.
  const [locked, setLocked] = useState(false);

  const reset = () => { setDeclined(new Set()); setSearch(""); setLocked(false); setError(""); setCells(null); setPreview(null); setConfirmed(new Set()); setDone(null); setFileName(""); setConsent(true); };
  const run = (work: () => Promise<void>) => {
    if (sending.current) return;
    sending.current = true;
    start(async () => {
      setError("");
      try { await work(); }
      catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível continuar. Tente novamente."); }
      finally { sending.current = false; }
    });
  };

  const choose = (file: File | undefined) => file && run(async () => {
    const content = await readFile(file);
    if (content.length < 2) throw new Error("A planilha precisa de uma linha de títulos e pelo menos uma pessoa");
    setFileName(file.name);
    setCells(content);
    setMapping(suggestMapping(content[0].map(String)));
  });

  const review = () => run(async () => {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    const rows = buildRows(cells!, mapping, { status, congregationId, allowWhatsapp: true }, active, today);
    if (!rows.length) throw new Error("A planilha não tem pessoas");
    const phones = [...new Set(rows.flatMap(item => item.row?.phone ?? []))];
    const emails = [...new Set(rows.flatMap(item => item.row?.email ?? []))];
    const existing = await actions.findExistingContacts(organizationId, phones, emails);
    setPreview({ importId: crypto.randomUUID(), rows: markDuplicates(rows, { phones: new Set(existing.phones.map(value => {
      const phone = optionalPhone(value);
      return phone.ok && phone.phone ? phone.phone : value;
    })), emails: new Set(existing.emails.map(value => value.toLowerCase())) }) });
    setConfirmed(new Set()); setDeclined(new Set()); setSearch(""); setLocked(false);
  });

  const rows = preview?.rows ?? [];
  const outgoing = preview ? rowsToSend(rows, confirmed, declined) : [];
  const names = new Map(rows.map(item => [item.line, item.name]));
  const withPhone = rowsToSend(rows, confirmed).filter(row => row.allowWhatsapp);
  const listed = withPhone.filter(row => names.get(row.line)!.toLowerCase().includes(search.trim().toLowerCase()));
  const frozen = pending || locked;
  const errors = rows.filter(item => item.error);
  const repeated = rows.filter(item => item.duplicate);
  const authorized = consent ? outgoing.filter(row => row.allowWhatsapp).length : 0;

  const submit = () => run(async () => {
    setLocked(true);
    const result = await actions.importPeople({ importId: preview!.importId, organizationId, fileName, consentDeclared: consent, rows: outgoing });
    if (!result.ok) { setError(result.message); return; }
    setDone(result);
    router.refresh();
  });

  const step = done ? "done" : preview ? "preview" : cells ? "columns" : "file";
  const header = (cells?.[0] ?? []).map(String);
  const alert = error && <p className="people-v2-form-error" role="alert">{error}</p>;
  const description = {
    file: `Excel ou CSV, até ${MAX_IMPORT_ROWS.toLocaleString("pt-BR")} pessoas. A primeira linha deve ter os títulos das colunas.`,
    columns: "Confira de qual coluna vem cada informação.",
    preview: "Nada foi gravado ainda.",
    done: "Importação concluída.",
  }[step];

  return <>
    <button ref={trigger} className="button button-secondary button-md" type="button" onClick={() => { reset(); setOpen(true); }}><Upload size={18} aria-hidden="true"/> Importar planilha</button>
    <Dialog open={open} onOpenChange={value => { if (!pending) setOpen(value); }}>
      <DialogContent title="Importar pessoas" description={description} className="people-import" onCloseAutoFocus={event => { event.preventDefault(); trigger.current?.focus(); }}>
        {!active.length ? <p className="people-v2-form-error" role="alert">Antes, cadastre uma congregação.</p> : step === "file" ? <>
          <label className="form-field"><span>Arquivo da planilha</span><input className="field" type="file" accept=".csv,.xlsx" disabled={pending} onChange={event => { choose(event.target.files?.[0]); event.target.value = ""; }}/></label>
          {pending && <p role="status">Lendo a planilha…</p>}
          {alert}
          <p className="people-import-help">O arquivo é lido no seu computador. <button type="button" className="people-import-link" onClick={() => download("modelo-pessoas.csv", TEMPLATE_CSV)}>Baixar planilha modelo</button></p>
        </> : step === "columns" ? <form className="people-v2-form" onSubmit={event => { event.preventDefault(); review(); }}>
          <p className="people-import-file">{fileName} · {cells!.length - 1} linhas</p>
          <div className="people-import-columns">{fields.map(([field, label]) => <label className="form-field" key={field}><span>{label}</span>
            <select className="select" required={field === "name"} value={mapping[field] ?? ""} onChange={event => setMapping(current => ({ ...current, [field]: event.target.value === "" ? undefined : Number(event.target.value) }))}>
              <option value="">{field === "name" ? "Escolha a coluna" : "Não tem"}</option>
              {header.map((title, index) => <option key={index} value={index}>{title || `Coluna ${index + 1}`}</option>)}
            </select></label>)}</div>
          <fieldset className="people-v2-group"><legend>Quando a planilha não informar</legend><div className="people-v2-form-pair">
            <label className="form-field"><span>Situação</span><select className="select" value={status} onChange={event => setStatus(event.target.value as "membro" | "visitante")}><option value="membro">Membro</option><option value="visitante">Visitante</option></select></label>
            <label className="form-field"><span>Congregação</span><select className="select" value={congregationId} onChange={event => setCongregationId(event.target.value)}>{active.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          </div></fieldset>
          {alert}
          <div className="dialog-actions"><button className="button button-secondary button-md" type="button" onClick={reset} disabled={pending}>Trocar arquivo</button><button className="button button-primary button-md" type="submit" disabled={pending}>{pending ? "Conferindo…" : "Conferir"}</button></div>
        </form> : step === "preview" ? <div className="people-v2-form">
          <dl className="people-import-counts"><div><dt>Prontas</dt><dd>{rows.length - errors.length - repeated.length}</dd></div><div><dt>Possíveis repetidas</dt><dd>{repeated.length}</dd></div><div><dt>Com erro</dt><dd>{errors.length}</dd></div></dl>
          {repeated.length > 0 && <details className="people-import-group" open><summary>Possíveis repetidas: marque quem deve entrar</summary><ul>{repeated.slice(0, shown).map(item => <li key={item.line}><label><input type="checkbox" checked={confirmed.has(item.line)} disabled={frozen} onChange={event => setConfirmed(current => { const next = new Set(current); if (event.target.checked) next.add(item.line); else next.delete(item.line); return next; })}/><span>Linha {item.line} · {item.name}<small>{item.duplicate === "existing" ? "Mesmo telefone ou e-mail de um cadastro" : "Mesmo telefone ou e-mail de outra linha"}</small></span></label></li>)}</ul>{repeated.length > shown && <p>Mostrando {shown} de {repeated.length}. As demais ficam fora e vão no arquivo de recusadas.</p>}</details>}
          {errors.length > 0 && <details className="people-import-group"><summary>Linhas com erro</summary><ul>{errors.slice(0, shown).map(item => <li key={item.line}>Linha {item.line} · {item.name || "sem nome"}: {item.error}</li>)}</ul>{errors.length > shown && <p>Mostrando {shown} de {errors.length}.</p>}</details>}
          <label className="people-import-consent"><input type="checkbox" checked={consent} disabled={frozen} onChange={event => setConsent(event.target.checked)}/><span>Estas pessoas autorizam receber mensagens da igreja pelo WhatsApp<small>{authorized} {authorized === 1 ? "pessoa será marcada" : "pessoas serão marcadas"}. Quem pedir para não receber pode ser desmarcado no perfil.</small></span></label>
          {consent && withPhone.length > 0 && <details className="people-import-group"><summary>Escolher quem recebe no WhatsApp</summary>
            {withPhone.length > 8 && <label className="form-field"><span>Buscar na planilha</span><input className="field" type="search" value={search} onChange={event => setSearch(event.target.value)}/></label>}
            <ul>{listed.slice(0, shown).map(row => <li key={row.line}><label><input type="checkbox" checked={!declined.has(row.line)} disabled={frozen} onChange={event => setDeclined(current => { const next = new Set(current); if (event.target.checked) next.delete(row.line); else next.add(row.line); return next; })}/><span>{names.get(row.line)}<small>Linha {row.line} · {row.phone}</small></span></label></li>)}</ul>
            {listed.length > shown && <p>Mostrando {shown} de {listed.length}. Busque pelo nome para achar os demais.</p>}
          </details>}
          {alert}
          {locked && !pending && <p className="people-import-help">A seleção está travada para que ninguém seja cadastrado duas vezes. Tente de novo ou feche e confira a lista de pessoas.</p>}
          <div className="dialog-actions"><button className="button button-secondary button-md" type="button" onClick={() => { setError(""); setPreview(null); }} disabled={frozen}>Voltar</button><button className="button button-primary button-md" type="button" onClick={submit} disabled={pending || !outgoing.length} aria-busy={pending || undefined}>{pending ? "Importando…" : `Importar ${outgoing.length} ${outgoing.length === 1 ? "pessoa" : "pessoas"}`}</button></div>
        </div> : <div className="people-v2-form" role="status">
          <p className="people-import-result"><strong>{done!.imported}</strong> {done!.imported === 1 ? "pessoa cadastrada" : "pessoas cadastradas"}.</p>
          <p>Ninguém recebeu mensagem de boas-vindas. Mensagens programadas que ainda não foram enviadas podem incluir as pessoas importadas.</p>
          <div className="dialog-actions">{done!.imported < rows.length && <button className="button button-secondary button-md" type="button" onClick={() => download("nao-importadas.csv", rejectedCsv(rows, confirmed, done!.skipped))}>Baixar quem ficou de fora</button>}<button className="button button-primary button-md" type="button" onClick={() => setOpen(false)}>Fechar</button></div>
        </div>}
      </DialogContent>
    </Dialog>
  </>;
}
