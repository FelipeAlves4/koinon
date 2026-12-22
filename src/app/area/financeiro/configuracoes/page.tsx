import { redirect } from "next/navigation";
import { AreaShell } from "@/components/area-shell";
import { getAreaContext } from "@/lib/area-data";
import { createClient } from "@/lib/supabase/server";
import { requireFinanceAccess } from "@/lib/finance-server";
import { savePix } from "../actions";
import { FinanceIntro, FinanceNav, FinanceNotice } from "../finance-ui";

export const dynamic = "force-dynamic";
export default async function FinanceSettings({ searchParams }: { searchParams: Promise<{ org?: string; status?: string }> }) {
  const q = await searchParams, context = await getAreaContext(q.org);
  if (!context) redirect("/area?notice=access");
  const org = context.organization.id;
  await requireFinanceAccess(org, ["administrador_financeiro"]);
  const db = await createClient();
  const { data: settings, error } = await db.from("finance_settings").select("pix_key,pix_type,instructions,published,updated_at")
    .eq("organization_id", org).single();
  if (error) throw new Error("Não foi possível carregar as informações de contribuição.");
  return <AreaShell context={context} module="financeiro"><div className="finance-page">
    <FinanceIntro title="Contribuições e Pix" description="Escolha o que os membros podem consultar. A chave só aparece para eles após a publicação."/>
    <FinanceNav org={org} current="/configuracoes" role="administrador_financeiro"/><FinanceNotice status={q.status}/>
    <section className="finance-card"><h3>Informações para contribuir</h3><form className="finance-form" action={savePix}><input type="hidden" name="org" value={org}/>
      <div className="finance-form-row"><label>Tipo de chave Pix<select name="type" defaultValue={settings?.pix_type ?? "email"}><option value="email">E-mail</option><option value="cnpj">CNPJ institucional</option><option value="telefone">Telefone</option><option value="aleatoria">Chave aleatória</option><option value="cpf">CPF</option></select></label>
      <label>Chave Pix<input name="key" defaultValue={settings?.pix_key ?? ""} autoComplete="off"/></label></div>
      <p className="finance-muted">Prefira uma chave institucional. CPF e telefone pessoais podem expor dados de uma pessoa.</p>
      <label>Instruções opcionais<textarea name="instructions" defaultValue={settings?.instructions ?? ""} maxLength={1500} placeholder="Como sua igreja orienta dízimos, ofertas e doações?"/></label>
      <label className="finance-checkbox"><input type="checkbox" name="published" defaultChecked={settings?.published ?? false}/> Publicar para os membros</label>
      <button className="finance-button">Salvar informações</button></form></section>
  </div></AreaShell>;
}
