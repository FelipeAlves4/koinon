"use client";
import { useFormStatus } from "react-dom";

/** Botão de envio que se desativa enquanto o formulário está sendo processado (evita pedidos duplicados e e-mails repetidos). */
export function SubmitButton({ children, pending: pendingLabel = "Enviando…", disabled = false }: { children: React.ReactNode; pending?: string; disabled?: boolean }) {
  const { pending } = useFormStatus();
  return <button className="button button-primary button-md" type="submit" disabled={disabled || pending} aria-disabled={disabled || pending} aria-busy={pending}>{pending ? pendingLabel : children}</button>;
}
