"use client";

import { useMemo, useState, useTransition } from "react";
import { Copy, MessageCircle, Pencil, Plus, Power, Variable } from "lucide-react";
import { duplicateMessageTemplate, saveMessageTemplate, setMessageTemplateActive } from "@/app/area/comunicacao/actions";
import { allowedTemplateVariables, purposeLabel, renderTemplatePreview, starterTemplates, templatePurposes, type TemplatePurpose } from "@/lib/message-templates";

export type MessageTemplate = { id: string; name: string; purpose: TemplatePurpose; body: string; active: boolean; updated_at: string };

export function MessageTemplatesPanel({ organizationId, templates }: { organizationId: string; templates: MessageTemplate[] }) {
  const [editor, setEditor] = useState<MessageTemplate | { name: string; purpose: TemplatePurpose; body: string } | null>(null);
  return <div className="templates-page">
    <header className="templates-heading">
      <div><span>SALMO23 COMUNICAÇÃO</span><h2>Mensagens com intenção, revisão humana.</h2><p>Crie modelos reutilizáveis para sua equipe. Estes modelos internos não são enviados daqui nem substituem os modelos aprovados pela Meta.</p></div>
      <button className="button button-primary button-md" onClick={() => setEditor({ name: "", purpose: "boas-vindas", body: "" })}><Plus size={17} />Novo modelo</button>
    </header>
    <section className="templates-notice"><MessageCircle size={18} /><div><b>Modelos internos</b><p>Servem às automações simuladas. Disparos pelo WhatsApp usam somente modelos aprovados pela Meta.</p></div></section>
    {!templates.length && <section className="starter-library" aria-label="Modelos iniciais"><div><span>COMECE RÁPIDO</span><h3>Modelos iniciais personalizáveis</h3><p>Escolha um ponto de partida e ajuste a linguagem da sua comunidade.</p></div><div className="starter-grid">{starterTemplates.map(template => <article key={template.purpose}><b>{template.name}</b><small>{purposeLabel(template.purpose)}</small><button className="text-link" onClick={() => setEditor(template)}>Usar modelo</button></article>)}</div></section>}
    {templates.length > 0 && <section className="template-list" aria-label="Modelos salvos">{templates.map(template => <TemplateCard key={template.id} template={template} organizationId={organizationId} edit={() => setEditor(template)} />)}</section>}
    {editor && <TemplateEditor organizationId={organizationId} template={editor} close={() => setEditor(null)} />}
  </div>;
}

function TemplateCard({ template, organizationId, edit }: { template: MessageTemplate; organizationId: string; edit: () => void }) {
  const [pending, start] = useTransition();
  return <article className="template-card"><div className="template-card-head"><div><span className={template.active ? "template-status active" : "template-status"}>{template.active ? "Ativo" : "Inativo"}</span><h3>{template.name}</h3><p>{purposeLabel(template.purpose)}</p></div><button className="icon-button" aria-label={`Editar ${template.name}`} onClick={edit}><Pencil size={17} /></button></div><p className="template-copy">{template.body}</p><footer><small>Atualizado em {new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium" }).format(new Date(template.updated_at))}</small><div><form action={form => start(() => duplicateMessageTemplate(form))}><input type="hidden" name="templateId" value={template.id}/><input type="hidden" name="organizationId" value={organizationId}/><button className="button button-secondary button-sm" disabled={pending}><Copy size={14} />Duplicar</button></form><form action={form => start(() => setMessageTemplateActive(form))}><input type="hidden" name="templateId" value={template.id}/><input type="hidden" name="organizationId" value={organizationId}/><input type="hidden" name="active" value={template.active ? "false" : "true"}/><button className="button button-secondary button-sm" disabled={pending}><Power size={14} />{template.active ? "Desativar" : "Ativar"}</button></form></div></footer></article>;
}

function TemplateEditor({ organizationId, template, close }: { organizationId: string; template: MessageTemplate | { name: string; purpose: TemplatePurpose; body: string }; close: () => void }) {
  const [name, setName] = useState(template.name); const [purpose, setPurpose] = useState<TemplatePurpose>(template.purpose); const [body, setBody] = useState(template.body); const [active, setActive] = useState("active" in template ? template.active : true); const [error, setError] = useState(""); const [pending, start] = useTransition();
  const preview = useMemo(() => renderTemplatePreview(body, { nome: "Mariana", igreja: "Comunidade Salmo23", data: "domingo, 10h", evento: "Encontro de famílias" }), [body]);
  const insertVariable = (value: string) => setBody(old => `${old}${old && !old.endsWith(" ") ? " " : ""}{${value}}`);
  return <div className="people-modal" role="dialog" aria-modal="true" aria-label="Editor de modelo"><form className="dialog-content template-editor" action={form => start(async () => { try { await saveMessageTemplate(form); close(); } catch (reason) { setError(reason instanceof Error ? reason.message : "Não foi possível salvar."); } })}>
    <input type="hidden" name="id" value={"id" in template ? template.id : ""}/><input type="hidden" name="organizationId" value={organizationId}/><input type="hidden" name="active" value={String(active)}/>
    <div className="dialog-head"><div><span>EDITOR DE MODELO</span><h2 className="dialog-title">{"id" in template ? "Editar modelo" : "Novo modelo"}</h2><p>Use apenas as variáveis autorizadas para manter a comunicação previsível.</p></div><button type="button" className="icon-button" aria-label="Fechar" onClick={close}>×</button></div>
    <div className="template-editor-grid"><div className="template-form"><label className="form-field">Nome<input className="field" name="name" value={name} maxLength={100} onChange={event => setName(event.target.value)} required /></label><label className="form-field">Finalidade<select className="select" name="purpose" value={purpose} onChange={event => setPurpose(event.target.value as TemplatePurpose)}>{templatePurposes.map(item => <option value={item} key={item}>{purposeLabel(item)}</option>)}</select></label><div className="template-variable-row"><Variable size={15}/><span>Variáveis:</span>{allowedTemplateVariables.map(variable => <button type="button" key={variable} onClick={() => insertVariable(variable)}>{`{${variable}}`}</button>)}</div><label className="form-field">Mensagem<textarea className="field" name="body" rows={8} value={body} maxLength={1200} onChange={event => setBody(event.target.value)} required /></label><div className="template-editor-meta"><span>{body.length}/1200 caracteres</span><label><input type="checkbox" checked={active} onChange={event => setActive(event.target.checked)} /> Ativo para uso futuro</label></div></div><aside className="whatsapp-preview"><span>PRÉ-VISUALIZAÇÃO</span><div className="whatsapp-phone"><b>Comunidade Salmo23</b><small>online</small></div><div className="whatsapp-bubble">{preview || "Escreva uma mensagem para ver a pré-visualização."}<time>10:30 ✓✓</time></div><p>Prévia local. Nenhuma mensagem será enviada.</p></aside></div>
    {error && <p role="alert" className="field-error">{error}</p>}<div className="dialog-actions"><button type="button" className="button button-secondary button-md" onClick={close}>Cancelar</button><button className="button button-primary button-md" disabled={pending}>{pending ? "Salvando…" : "Salvar modelo"}</button></div>
  </form></div>;
}
