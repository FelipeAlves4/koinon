"use client";
import { useFormStatus } from "react-dom";

/** Botão de envio que se desativa enquanto o formulário está sendo processado (evita pedidos duplicados e e-mails repetidos). */
export function SubmitButton({ children, pending: pendingLabel = "Enviando…", disabled = false, ariaLabel }: { children: React.ReactNode; pending?: string; disabled?: boolean; ariaLabel?: string }) {
  const { pending } = useFormStatus();
  return <button className="button button-primary button-md" type="submit" disabled={disabled || pending} aria-disabled={disabled || pending} aria-busy={pending} aria-label={pending ? pendingLabel : ariaLabel}>{pending ? pendingLabel : children}</button>;
}
