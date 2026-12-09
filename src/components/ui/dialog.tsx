"use client";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;
export function DialogContent({ children, title, description, onCloseAutoFocus, onOpenAutoFocus, className, overlayClassName }: { children: React.ReactNode; title: string; description?: string; onCloseAutoFocus?: React.ComponentProps<typeof DialogPrimitive.Content>["onCloseAutoFocus"]; className?: string; overlayClassName?: string; onOpenAutoFocus?: React.ComponentProps<typeof DialogPrimitive.Content>["onOpenAutoFocus"] }) {
  return <DialogPrimitive.Portal><DialogPrimitive.Overlay className={overlayClassName ? `dialog-overlay ${overlayClassName}` : "dialog-overlay"} /><DialogPrimitive.Content className={className ? `dialog-content ${className}` : "dialog-content"} onCloseAutoFocus={onCloseAutoFocus} onOpenAutoFocus={onOpenAutoFocus}><div className="dialog-head"><div><DialogPrimitive.Title className="dialog-title">{title}</DialogPrimitive.Title>{description && <DialogPrimitive.Description className="muted">{description}</DialogPrimitive.Description>}</div><DialogPrimitive.Close className="icon-button" aria-label="Fechar"><X size={18}/></DialogPrimitive.Close></div>{children}</DialogPrimitive.Content></DialogPrimitive.Portal>;
}
