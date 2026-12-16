"use client";

import { useState, type ReactNode } from "react";
import { Button } from "./button";
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "./dialog";

type Props = {
  children: ReactNode; title: string; description: string; confirmLabel: string;
  /** Envia o formulário com este id; use para ações de servidor. */
  formId?: string;
  onConfirm?: () => void;
  disabled?: boolean; variant?: "secondary" | "ghost"; size?: "default" | "sm";
};

/** Pede confirmação antes de uma ação que tira acesso, apaga ou cancela. Fechar o diálogo não faz nada. */
export function ConfirmButton({ children, title, description, confirmLabel, formId, onConfirm, disabled, variant = "secondary", size = "sm" }: Props) {
  const [open, setOpen] = useState(false);
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild><Button type="button" variant={variant} size={size} disabled={disabled}>{children}</Button></DialogTrigger>
    <DialogContent title={title} description={description}>
      <div className="dialog-actions">
        <DialogClose asChild><Button type="button" variant="secondary">Voltar</Button></DialogClose>
        <Button type={formId ? "submit" : "button"} form={formId} variant="danger" onClick={() => { onConfirm?.(); setTimeout(() => setOpen(false)); }}>{confirmLabel}</Button>
      </div>
    </DialogContent>
  </Dialog>;
}
