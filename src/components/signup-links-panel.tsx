"use client";
import { Link2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type MouseEvent, type ReactNode } from "react";
import { duplicateSignupLink, publishSignupLink, resolveSignupReview, saveSignupLink, setSignupLinkState, type SignupResult } from "@/app/area/pessoas/signup-actions";
import { SignupForm } from "@/components/signup-form";
import { SignupQr } from "@/components/signup-qr";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { emptySignupConfig, REVIEW_REASONS, SIGNUP_COLORS, SIGNUP_ICONS, SIGNUP_ORIGINS, type SignupConfig } from "@/domain/signup-link";
import type { SignupAdmin, SignupLink } from "@/lib/signup-links";

type Congregation = { id: string; name: string; active: boolean };
type Editing = { id: string | null; revision: number | null; config: SignupConfig; saved: string };
type Props = { organizationId: string; organizationName: string; congregations: Congregation[]; admin: SignupAdmin | null };
type Options = [string, string][];

export function SignupLinksButton(props: Props) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return <>
    <button ref={trigger} type="button" className="button button-secondary button-md" onClick={() => setOpen(true)}><Link2 size={16} aria-hidden="true"/>Links de cadastro</button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="signup-drawer" title="Links de cadastro" description="Formulários públicos com link e QR Code." onCloseAutoFocus={event => { event.preventDefault(); trigger.current?.focus(); }}>
      <SignupLinksManager {...props}/>
    </DialogContent></Dialog>
  </>;
}

function SignupLinksManager({ organizationId, organizationName, congregations, admin }: Props) {
  const router = useRouter();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ id: string; action: "archive" | "rotate" } | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const [discarding, setDiscarding] = useState(false);
  const [opener, setOpener] = useState<HTMLButtonElement | null>(null);
  const newLink = useRef<HTMLButtonElement>(null);
  if (!admin) return <p className="people-v2-form-note">Os links de cadastro não estão disponíveis neste ambiente.</p>;

  const clear = () => { setMessage(""); setError(""); };
  const run = (action: () => Promise<SignupResult>, done: string, after?: () => void) => start(async () => {
    clear();
    try {
      const result = await action();
      if (result.ok) { setMessage(done); setConfirm(null); after?.(); }
      else setError(result.message);
      router.refresh();
    } catch { setError("Não foi possível concluir. Tente novamente."); }
  });
  const url = (link: SignupLink) => admin.publicOrigin ? `${admin.publicOrigin}/f/${link.slug}` : null;
  const feedback = <><p role="status" className="signup-status">{message}</p>{error && <p role="alert" className="people-v2-form-error">{error}</p>}</>;

  const openEditor = (from: HTMLButtonElement, id: string | null, revision: number | null, config: SignupConfig) => {
    setOpener(from); clear(); setDiscarding(false); setEditing({ id, revision, config, saved: JSON.stringify(config) });
  };
  const close = () => { setEditing(null); setDiscarding(false); setError(""); };
  // Esc, the overlay, the X and Cancelar never drop typed data without asking.
  const requestClose = () => {
    if (pending || !editing) return;
    if (discarding) setDiscarding(false);
    else if (JSON.stringify(editing.config) !== editing.saved) setDiscarding(true);
    else close();
  };
  const save = (publish: boolean) => {
    if (!editing) return;
    setDiscarding(false);
    run(async () => {
      const saved = await saveSignupLink(organizationId, editing.id, editing.revision, editing.config);
      if (!saved.ok || !saved.id) return saved;
      const id = saved.id, revision = editing.id ? (editing.revision ?? 0) + 1 : 1;
      // Keep the saved identity even if publication is refused.
      setEditing(current => current && { ...current, id, revision, saved: JSON.stringify(editing.config) });
      if (!publish) return saved;
      const published = await publishSignupLink(organizationId, id, revision);
      if (published.ok) setEditing(null);
      return published;
    }, publish ? "Link publicado." : "Rascunho salvo.");
  };

  return <div className="signup-admin">
    <button ref={newLink} type="button" className="button button-primary button-md" onClick={event => openEditor(event.currentTarget, null, null, emptySignupConfig(congregations.find(item => item.active)?.id ?? null, admin.assignees[0]?.id ?? null))}>Novo link</button>
    {!admin.publicOrigin && <p className="people-v2-form-note">O endereço público ainda não foi configurado neste ambiente: cópia e QR Code ficam indisponíveis.</p>}
    {!editing && feedback}
    {admin.links.length === 0 && <p className="people-v2-form-note">Nenhum link ainda. Crie o primeiro para receber cadastros.</p>}
    <ul className="signup-links">{admin.links.map(link => {
      const address = url(link), title = link.draft.title;
      const action = (label: string, onClick: (event: MouseEvent<HTMLButtonElement>) => void, extra: { disabled?: boolean; expanded?: boolean } = {}) =>
        <button type="button" className="button button-secondary button-sm" disabled={pending || extra.disabled} aria-expanded={extra.expanded} aria-label={`${label}: ${title}`} onClick={onClick}>{label}</button>;
      return <li key={link.id}>
        <div className="signup-link-head"><span aria-hidden="true" style={{ background: SIGNUP_COLORS[link.draft.color].value }}>{link.draft.icon}</span>
          <div><h3>{title}</h3><small>{link.active ? "Ativo" : "Inativo"} · {link.draft.allowModeSwitch ? "Rápido e completo" : link.draft.defaultMode === "quick" ? "Rápido" : "Completo"} · {link.submissions} {link.submissions === 1 ? "envio aceito" : "envios aceitos"}{link.pendingChanges ? " · alterações não publicadas" : ""}</small></div></div>
        {address && <p className="signup-url">{address}</p>}
        <div className="signup-link-actions">
          {action("Copiar link", async () => { clear(); try { await navigator.clipboard.writeText(address!); setMessage("Link copiado."); } catch { setError("Não foi possível copiar. Selecione o endereço e copie."); } }, { disabled: !address })}
          {action("QR Code", () => setQr(qr === link.id ? null : link.id), { disabled: !address || !link.active, expanded: qr === link.id })}
          {action("Editar", event => openEditor(event.currentTarget, link.id, link.revision, link.draft))}
          {link.active
            ? action("Desativar", () => run(() => setSignupLinkState(organizationId, link.id, "unpublish"), "Link desativado."))
            : action("Publicar", () => run(() => publishSignupLink(organizationId, link.id, link.revision), "Link publicado."))}
          {action("Duplicar", () => run(() => duplicateSignupLink(organizationId, link.id), "Cópia criada como rascunho."))}
          {action("Trocar endereço", () => setConfirm({ id: link.id, action: "rotate" }))}
          {action("Arquivar", () => setConfirm({ id: link.id, action: "archive" }))}
        </div>
        {confirm?.id === link.id && <div className="signup-confirm" role="group" aria-label="Confirmação"><p>{confirm.action === "rotate" ? "O endereço e os QR Codes já impressos deixarão de funcionar." : "O link sai da lista e deixa de receber cadastros."}</p>
          <button type="button" className="button button-primary button-sm" autoFocus disabled={pending} onClick={() => run(() => setSignupLinkState(organizationId, link.id, confirm.action), confirm.action === "rotate" ? "Novo endereço gerado." : "Link arquivado.")}>Confirmar</button>
          <button type="button" className="button button-ghost button-sm" onClick={() => setConfirm(null)}>Cancelar</button></div>}
        {qr === link.id && address && link.active && <SignupQr url={address} title={title}/>}
      </li>;
    })}</ul>
    {admin.reviews.length > 0 && <section aria-labelledby="signup-reviews"><h3 id="signup-reviews">Para revisar ({admin.reviews.length})</h3><ul className="signup-links">{admin.reviews.map(review => <li key={review.id}>
      <strong>{review.contact?.name ?? "Cadastro"}</strong><small>{review.linkTitle} · {new Date(review.createdAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</small>
      <p>{REVIEW_REASONS[review.reason]}</p>
      <p className="signup-url">{[...new Set([review.contact?.whatsapp, review.contact?.phone, review.contact?.email])].filter(Boolean).join(" · ")}</p>
      <div className="signup-link-actions">{review.personId && <Link className="button button-secondary button-sm" href={`/area/pessoas/${review.personId}?org=${organizationId}`}>Abrir perfil</Link>}
        <button type="button" className="button button-ghost button-sm" disabled={pending} onClick={() => run(() => resolveSignupReview(organizationId, review.id), "Revisão concluída.")}>Marcar como revisado</button></div>
    </li>)}</ul></section>}
    <Dialog open={editing !== null} onOpenChange={value => { if (!value) requestClose(); }}>
      {editing && <DialogContent className="signup-modal" overlayClassName="signup-modal-overlay" title={editing.id ? "Editar link" : "Novo link"} description="Monte o formulário. Nada fica público antes de publicar."
        onOpenAutoFocus={event => { event.preventDefault(); (event.currentTarget as HTMLElement).querySelector<HTMLInputElement>("[data-initial-focus]")?.focus(); }}
        onCloseAutoFocus={event => { event.preventDefault(); (opener?.isConnected && !opener.disabled ? opener : newLink.current)?.focus(); }}>
        <SignupEditor editing={editing} admin={admin} congregations={congregations} organizationName={organizationName} pending={pending} feedback={feedback}
          published={admin.links.some(link => link.id === editing.id && link.active)}
          onChange={config => { setDiscarding(false); setEditing({ ...editing, config }); }}
          onCancel={requestClose} onSave={save}
          discard={discarding ? <div className="signup-confirm" role="group" aria-label="Descartar alterações"><p>Há alterações não salvas.</p>
            <button type="button" className="button button-primary button-sm" autoFocus onClick={() => setDiscarding(false)}>Continuar editando</button>
            <button type="button" className="button button-ghost button-sm" onClick={close}>Descartar</button></div> : null}/>
      </DialogContent>}
    </Dialog>
  </div>;
}

const FIELD_LABELS = { whatsapp: "WhatsApp", phone: "Telefone", email: "E-mail", heardFrom: "Origem informada pelo visitante", firstVisit: "Primeira visita", wantsContact: "Interesse em receber contato" } as const;

function Select({ label, value, options, onChange }: { label: string; value: string; options: Options; onChange: (value: string) => void }) {
  return <label>{label}<select className="select" value={value} onChange={event => onChange(event.target.value)}>{options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}</select></label>;
}

function SignupEditor({ editing, admin, congregations, organizationName, pending, published, feedback, discard, onChange, onCancel, onSave }: {
  editing: Editing; admin: SignupAdmin; congregations: Congregation[]; organizationName: string; pending: boolean; published: boolean; feedback: ReactNode; discard: ReactNode;
  onChange: (config: SignupConfig) => void; onCancel: () => void; onSave: (publish: boolean) => void;
}) {
  const config = editing.config;
  const set = (patch: Partial<SignupConfig>) => onChange({ ...config, ...patch });
  const full = config.defaultMode === "full" || config.allowModeSwitch;
  const newJourney = () => ({ key: crypto.randomUUID(), definitionId: "", title: "", description: "" });
  const setJourney = (index: number, patch: Partial<SignupConfig["journeys"][number]>) => set({ journeys: config.journeys.map((item, i) => i === index ? { ...item, ...patch } : item) });
  const named = (items: { id: string; name: string }[]): Options => [["", "Selecione"], ...items.map(item => [item.id, item.name] as [string, string])];

  return <form className="signup-editor" onSubmit={event => { event.preventDefault(); onSave(false); }}>
    <label>Título<input className="field" data-initial-focus value={config.title} maxLength={80} onChange={event => set({ title: event.target.value })}/></label>
    <fieldset className="signup-swatches"><legend>Ícone</legend>{SIGNUP_ICONS.map(icon => <label key={icon}><input type="radio" name="icon" aria-label={`Ícone ${icon}`} checked={config.icon === icon} onChange={() => set({ icon })}/><span aria-hidden="true">{icon}</span></label>)}</fieldset>
    <fieldset className="signup-swatches"><legend>Cor principal</legend>{Object.entries(SIGNUP_COLORS).map(([key, color]) => <label key={key}><input type="radio" name="color" aria-label={color.label} checked={config.color === key} onChange={() => set({ color: key as SignupConfig["color"] })}/><span aria-hidden="true" style={{ background: color.value, color: "#fff" }}>{color.label}</span></label>)}</fieldset>
    <label>Mensagem de boas-vindas<textarea className="textarea" value={config.welcome} maxLength={300} rows={2} onChange={event => set({ welcome: event.target.value })}/></label>
    <label>Mensagem de agradecimento<textarea className="textarea" value={config.thanks} maxLength={300} rows={2} onChange={event => set({ thanks: event.target.value })}/></label>
    <Select label="Congregação" value={config.congregationId ?? ""} options={named(congregations.filter(item => item.active))} onChange={value => set({ congregationId: value || null })}/>
    <Select label="Responsável pastoral padrão" value={config.assigneeId ?? ""} options={named(admin.assignees.map(item => ({ id: item.id, name: item.label })))} onChange={value => set({ assigneeId: value || null })}/>
    <Select label="Origem do cadastro" value={config.origin} options={Object.entries(SIGNUP_ORIGINS)} onChange={value => set({ origin: value as SignupConfig["origin"] })}/>
    <Select label="Modo inicial" value={config.defaultMode} options={[["quick", "Rápido: nome e WhatsApp"], ["full", "Completo: campos escolhidos"]]} onChange={value => set({ defaultMode: value as SignupConfig["defaultMode"] })}/>
    <label className="signup-inline"><input type="checkbox" checked={config.allowModeSwitch} onChange={event => set({ allowModeSwitch: event.target.checked })}/>O visitante pode alternar entre os modos</label>
    {full && <fieldset className="signup-fields"><legend>Campos do modo completo</legend><p>Nome completo é sempre obrigatório. Peça somente o necessário.</p>
      {(Object.keys(FIELD_LABELS) as (keyof typeof FIELD_LABELS)[]).map(field => <Select key={field} label={FIELD_LABELS[field]} value={config.fields[field]}
        options={[["off", "Não pedir"], ["optional", "Opcional"], ...(field === "firstVisit" || field === "wantsContact" ? [] : [["required", "Obrigatório"] as [string, string]])]}
        onChange={value => set({ fields: { ...config.fields, [field]: value } })}/>)}
    </fieldset>}
    <Select label="Vínculo com jornada" value={config.journeyMode} options={[["none", "Sem jornada: somente cadastro"], ["auto", "Automática"], ["choice", "A pessoa escolhe"]]} onChange={value => {
      const journeyMode = value as SignupConfig["journeyMode"];
      set({ journeyMode, journeys: journeyMode === "none" ? [] : config.journeys.length ? config.journeys.slice(0, journeyMode === "auto" ? 1 : 6) : [newJourney()] });
    }}/>
    {config.journeyMode !== "none" && admin.journeys.length === 0 && <p className="people-v2-form-note">Publique uma jornada em Jornadas antes de vincular.</p>}
    {config.journeys.map((journey, index) => <fieldset key={journey.key} className="signup-fields"><legend>{config.journeyMode === "auto" ? "Jornada vinculada" : `Opção ${index + 1}`}</legend>
      <Select label="Jornada publicada" value={journey.definitionId} options={named(admin.journeys)} onChange={value => setJourney(index, { definitionId: value, title: journey.title || (admin.journeys.find(item => item.id === value)?.name.slice(0, 80) ?? "") })}/>
      <label>Título público<input className="field" value={journey.title} maxLength={80} onChange={event => setJourney(index, { title: event.target.value })}/></label>
      <label>Descrição pública (opcional)<input className="field" value={journey.description} maxLength={200} onChange={event => setJourney(index, { description: event.target.value })}/></label>
      {config.journeyMode === "choice" && config.journeys.length > 1 && <button type="button" className="button button-ghost button-sm" onClick={() => set({ journeys: config.journeys.filter((_, i) => i !== index) })}>Remover opção</button>}
    </fieldset>)}
    {config.journeyMode === "choice" && config.journeys.length < 6 && <button type="button" className="button button-secondary button-sm" onClick={() => set({ journeys: [...config.journeys, newJourney()] })}>Adicionar opção</button>}
    <details className="signup-preview"><summary>Prévia pública</summary>
      <SignupForm preview slug="previa" key={`${config.defaultMode}-${config.allowModeSwitch}`} link={{ churchName: organizationName, congregationName: congregations.find(item => item.id === config.congregationId)?.name ?? "Congregação", version: 1, title: config.title, icon: config.icon, color: config.color, welcome: config.welcome, thanks: config.thanks, defaultMode: config.defaultMode, allowModeSwitch: config.allowModeSwitch, fields: config.fields, journeys: config.journeyMode === "choice" ? config.journeys.map(({ key, title, description }) => ({ key, title, description })) : [] }}/>
    </details>
    <div className="signup-modal-footer">{feedback}{discard}
    <div className="signup-editor-actions"><button type="button" className="button button-ghost button-md" disabled={pending} onClick={onCancel}>Cancelar</button><button type="submit" className="button button-secondary button-md" disabled={pending}>Salvar rascunho</button>
      <button type="button" className="button button-primary button-md" disabled={pending} onClick={() => onSave(true)}>{published ? "Salvar e publicar alterações" : "Salvar e publicar"}</button></div></div>
  </form>;
}
