"use client";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { useRef } from "react";
import { X } from "lucide-react";
export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;
export function DialogContent({ children, title, description, onCloseAutoFocus, onOpenAutoFocus, className, overlayClassName }: { children: React.ReactNode; title: string; description?: string; onCloseAutoFocus?: React.ComponentProps<typeof DialogPrimitive.Content>["onCloseAutoFocus"]; className?: string; overlayClassName?: string; onOpenAutoFocus?: React.ComponentProps<typeof DialogPrimitive.Content>["onOpenAutoFocus"] }) {
  // Radix only returns focus to a <Trigger>. Dialogs opened from state (no Trigger) would drop focus on <body>,
  // so remember what had focus when the dialog opened and give it back on close if it is still on the page.
  const opener = useRef<HTMLElement | null>(null);
  const remember: typeof onOpenAutoFocus = event => {
    const active = document.activeElement;
    opener.current = active instanceof HTMLElement && active !== document.body ? active : null;
    onOpenAutoFocus?.(event);
  };
  const restore: typeof onCloseAutoFocus = event => {
    onCloseAutoFocus?.(event);
    const target = opener.current;
    if (!event.defaultPrevented && target?.isConnected) { event.preventDefault(); target.focus(); }
  };
  return <DialogPrimitive.Portal><DialogPrimitive.Overlay className={overlayClassName ? `dialog-overlay ${overlayClassName}` : "dialog-overlay"} /><DialogPrimitive.Content className={className ? `dialog-content ${className}` : "dialog-content"} onCloseAutoFocus={restore} onOpenAutoFocus={remember}><div className="dialog-head"><div><DialogPrimitive.Title className="dialog-title">{title}</DialogPrimitive.Title>{description && <DialogPrimitive.Description className="muted">{description}</DialogPrimitive.Description>}</div><DialogPrimitive.Close className="icon-button" aria-label="Fechar"><X size={18}/></DialogPrimitive.Close></div>{children}</DialogPrimitive.Content></DialogPrimitive.Portal>;
}
