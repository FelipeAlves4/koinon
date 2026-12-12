"use client";
import { useRef, useState, type CSSProperties, type FormEvent, type InputHTMLAttributes } from "react";
import { QUICK_FIELDS, SIGNUP_COLORS, SIGNUP_ORIGINS, type PublicSignupLink } from "@/domain/signup-link";

type Errors = Partial<Record<"name" | "phone" | "whatsapp" | "email" | "heardFrom", string>>;
const CONTACT_FIELDS = ["whatsapp", "phone", "email", "heardFrom"] as const;

/** The public page and the manager preview share this form; the preview never sends. */
export function SignupForm({ slug, link, preview = false }: { slug: string; link: PublicSignupLink; preview?: boolean }) {
  const [mode, setMode] = useState(link.defaultMode);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState("");
  const [state, setState] = useState<"editing" | "sending" | "sent">("editing");
  const key = useRef<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const fields = mode === "quick" ? QUICK_FIELDS : link.fields;
  const Heading = preview ? "h4" : "h1";
  // The preview lives inside the editor form, and forms cannot nest.
  const Body = preview ? "div" : "form";

  async function send(event: FormEvent) {
    event.preventDefault();
    if (preview || state === "sending") return;
    const element = event.currentTarget as HTMLFormElement, form = new FormData(element);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const next: Errors = {};
    if (text("name").length < 2) next.name = "Informe seu nome completo.";
    for (const field of CONTACT_FIELDS) {
      if (fields[field] === "off") continue;
      const value = text(field);
      if (!value) { if (fields[field] === "required") next[field] = "Preencha este campo."; }
      else if ((field === "phone" || field === "whatsapp") && value.replace(/\D/g, "").length < 10) next[field] = "Informe o número com DDD.";
      else if (field === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) next[field] = "Informe um e-mail válido.";
    }
    setErrors(next); setFailure("");
    const first = Object.keys(next)[0];
    if (first) { (element.elements.namedItem(first) as HTMLElement | null)?.focus(); return; }

    const data: Record<string, unknown> = { name: text("name") };
    for (const field of CONTACT_FIELDS) if (fields[field] !== "off" && text(field)) data[field] = text(field);
    for (const field of ["firstVisit", "wantsContact"] as const) if (fields[field] !== "off" && form.get(field)) data[field] = true;
    if (text("journey")) data.journey = text("journey");
    // The same key is reused on retries, so a repeated send is recorded once.
    key.current ??= crypto.randomUUID();
    setState("sending");
    try {
      const response = await fetch(`/api/forms/${slug}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version: link.version, mode, idempotencyKey: key.current, website: text("website"), data }) });
      const result = await response.json() as { ok: boolean; message?: string };
      if (result.ok) { setState("sent"); return; }
      setFailure(result.message ?? "Não foi possível enviar.");
    } catch { setFailure("Sem conexão. Confira sua internet e tente novamente."); }
    setState("editing");
  }

  const input = (name: keyof Errors, label: string, required: boolean, props: InputHTMLAttributes<HTMLInputElement>) => <div className="signup-field">
    <label htmlFor={`signup-${name}`}>{label}{!required && <span> (opcional)</span>}</label>
    <input id={`signup-${name}`} name={name} required={required} aria-invalid={Boolean(errors[name])} aria-describedby={errors[name] ? `signup-${name}-error` : undefined} {...props}/>
    {errors[name] && <p id={`signup-${name}-error`} className="signup-error">{errors[name]}</p>}
  </div>;

  return <div ref={root} className="signup-card" style={{ "--signup-accent": SIGNUP_COLORS[link.color].value } as CSSProperties}>
    <header className="signup-head">
      <span className="signup-icon" aria-hidden="true">{link.icon}</span>
      <p className="signup-church">{link.churchName} · {link.congregationName}</p>
      <Heading>{link.title}</Heading>
      {link.welcome && <p>{link.welcome}</p>}
    </header>
    {state === "sent" ? <div className="signup-done" role="status"><strong>Enviado</strong><p>{link.thanks || "Recebemos seu cadastro. Obrigado!"}</p></div> :
    <Body className="signup-body" {...(preview ? {} : { onSubmit: send, noValidate: true })}>
      {link.allowModeSwitch && <fieldset className="signup-modes"><legend>Tipo de cadastro</legend>
        {([["quick", "Rápido"], ["full", "Completo"]] as const).map(([value, label]) => <label key={value}><input type="radio" name={preview ? "preview-mode" : "mode"} value={value} checked={mode === value} onChange={() => { setMode(value); setErrors({}); }}/>{label}</label>)}
      </fieldset>}
      {input("name", "Nome completo", true, { autoComplete: "name", maxLength: 160 })}
      {fields.whatsapp !== "off" && input("whatsapp", "WhatsApp com DDD", fields.whatsapp === "required", { type: "tel", inputMode: "tel", autoComplete: "tel", maxLength: 30 })}
      {fields.phone !== "off" && input("phone", "Telefone", fields.phone === "required", { type: "tel", inputMode: "tel", maxLength: 30 })}
      {fields.email !== "off" && input("email", "E-mail", fields.email === "required", { type: "email", autoComplete: "email", maxLength: 254 })}
      {fields.heardFrom !== "off" && <div className="signup-field"><label htmlFor="signup-heardFrom">Como você chegou até nós?{fields.heardFrom !== "required" && <span> (opcional)</span>}</label>
        <select id="signup-heardFrom" name="heardFrom" defaultValue="" aria-invalid={Boolean(errors.heardFrom)} aria-describedby={errors.heardFrom ? "signup-heardFrom-error" : undefined}><option value="">Selecione</option>{Object.entries(SIGNUP_ORIGINS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
        {errors.heardFrom && <p id="signup-heardFrom-error" className="signup-error">{errors.heardFrom}</p>}</div>}
      {link.journeys.length > 0 && <fieldset className="signup-choices"><legend>Como podemos acompanhar você?</legend>
        {link.journeys.map(journey => <label key={journey.key}><input type="radio" name="journey" value={journey.key}/><span><strong>{journey.title}</strong>{journey.description && <small>{journey.description}</small>}</span></label>)}
        <label><input type="radio" name="journey" value="" defaultChecked/><span><strong>Agora não</strong></span></label>
      </fieldset>}
      {fields.firstVisit !== "off" && <label className="signup-check"><input type="checkbox" name="firstVisit"/>Esta é minha primeira visita.</label>}
      {fields.wantsContact !== "off" && <label className="signup-check"><input type="checkbox" name="wantsContact"/>Autorizo {link.churchName} a entrar em contato pelo WhatsApp para me acolher. Posso retirar a autorização quando quiser.</label>}
      <div className="signup-trap" aria-hidden="true"><label>Não preencha<input name="website" tabIndex={-1} autoComplete="off"/></label></div>
      <p className="signup-privacy">Seus dados serão usados por {link.churchName} para registrar este cadastro. Contato pelo WhatsApp só com sua autorização. Para consultar, corrigir ou excluir seus dados, procure a secretaria da igreja. Leia a <a className="text-link" href="/privacidade" target="_blank" rel="noopener">Política de Privacidade</a>.</p>
      {failure && <p className="signup-failure" role="alert">{failure}</p>}
      <button type={preview ? "button" : "submit"} className="signup-submit" disabled={state === "sending" || preview}>{preview ? "Enviar (prévia)" : state === "sending" ? "Enviando…" : "Enviar"}</button>
    </Body>}
  </div>;
}
