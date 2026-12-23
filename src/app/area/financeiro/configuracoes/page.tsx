import { createClient } from "@/lib/supabase/server";
import { getFinancePage, requireFinanceAccess } from "@/lib/finance-server";
import { savePix } from "../actions";
import { FinanceIntro, FinanceNotice } from "../finance-ui";

export const dynamic = "force-dynamic";
export default async function FinanceSettings({ searchParams }: { searchParams: Promise<{ org?: string; status?: string }> }) {
  const q = await searchParams, org = (await getFinancePage(q.org)).organizationId;
  await requireFinanceAccess(org, ["administrador_financeiro"]);
  const db = await createClient();
  const { data: settings, error } = await db.from("finance_settings").select("pix_key,pix_type,instructions,published,updated_at")
    .eq("organization_id", org).single();
  if (error) throw new Error("Não foi possível carregar as informações de contribuição.");
  return <>
    <FinanceIntro title="Contribuições e Pix" description="Escolha o que os membros podem consultar. A chave só aparece para eles após a publicação."/>
    <FinanceNotice status={q.status}/>
    <div className="finance-columns finance-columns-wide"><section className="finance-card"><h3>Informações para contribuir</h3><form className="finance-form" action={savePix}><input type="hidden" name="org" value={org}/>
      <div className="finance-form-row"><label>Tipo de chave Pix<select name="type" defaultValue={settings?.pix_type ?? "email"}><option value="email">E-mail</option><option value="cnpj">CNPJ institucional</option><option value="telefone">Telefone</option><option value="aleatoria">Chave aleatória</option><option value="cpf">CPF</option></select></label>
      <label>Chave Pix<input name="key" defaultValue={settings?.pix_key ?? ""} autoComplete="off"/></label></div>
      <p className="finance-muted">Prefira uma chave institucional. CPF e telefone pessoais podem expor dados de uma pessoa.</p>
      <label>Instruções opcionais<textarea name="instructions" defaultValue={settings?.instructions ?? ""} maxLength={1500} placeholder="Como sua igreja orienta dízimos, ofertas e doações?"/></label>
      <label className="finance-checkbox"><input type="checkbox" name="published" defaultChecked={settings?.published ?? false}/> Publicar para os membros</label>
      <button className="finance-button">Salvar informações</button></form></section>
      <aside className="finance-preview" aria-label="Como o membro vê">
        <div className="finance-card-head"><h3>Como o membro vê</h3><span data-published={settings?.published || undefined}>{settings?.published ? "Publicado" : "Não publicado"}</span></div>
        {settings?.pix_key ? <><small>Chave Pix</small><strong>{settings.pix_key}</strong>{settings.instructions && <p>{settings.instructions}</p>}</>
          : <p>Salve uma chave Pix para ver a prévia aqui.</p>}
      </aside></div>
  </>;
}
