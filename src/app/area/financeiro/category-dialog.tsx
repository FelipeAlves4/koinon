"use client";

import { useState, useTransition } from "react";
import { Pencil, Plus } from "lucide-react";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import type { FinanceCategory } from "@/lib/finance-server";
import { saveCategory } from "./actions";

export function CategoryDialog({ org, category }: { org: string; category?: FinanceCategory }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    start(async () => {
      const result = await saveCategory(form).catch(() => ({ ok: false as const, message: "Sem resposta do servidor. Tente novamente." }));
      if (result.ok) setOpen(false); else setError(result.message);
    });
  };
  return <Dialog open={open} onOpenChange={next => { setOpen(next); setError(""); }}>
    <DialogTrigger asChild>{category
      ? <button type="button" className="finance-icon-button" aria-label={`Editar categoria ${category.name}`}><Pencil size={16} aria-hidden="true"/></button>
      : <button type="button" className="finance-button finance-button-new"><Plus size={18} aria-hidden="true"/>Nova categoria</button>}</DialogTrigger>
    <DialogContent title={category ? "Editar categoria" : "Nova categoria"} className="finance-dialog">
      <form className="finance-form" onSubmit={submit}>
        <input type="hidden" name="org" value={org}/>
        {category ? <><input type="hidden" name="id" value={category.id}/><input type="hidden" name="kind" value={category.kind}/></>
          : <label>Tipo<select name="kind"><option value="receita">Entrada</option><option value="despesa">Despesa</option></select></label>}
        <label>Nome<input name="name" defaultValue={category?.name ?? ""} minLength={2} maxLength={80} required/></label>
        {category && <label>Situação<select name="active" defaultValue={category.active ? "true" : "false"}><option value="true">Ativa</option><option value="false">Arquivada</option></select></label>}
        {error && <p className="finance-error" role="alert">{error}</p>}
        <button className="finance-button" disabled={pending}>{category ? "Salvar" : "Criar categoria"}</button>
      </form>
    </DialogContent>
  </Dialog>;
}
