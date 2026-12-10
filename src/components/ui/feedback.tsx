import type { ReactNode } from "react";
import { AlertTriangle, CheckCircle2, CircleSlash, Info, Inbox, Loader2, XCircle } from "lucide-react";

export type StateKind = "loading" | "success" | "warning" | "error" | "info" | "empty" | "unavailable";

const icons: Record<StateKind, ReactNode> = {
  loading: <Loader2 size={20} aria-hidden="true" />, success: <CheckCircle2 size={20} aria-hidden="true" />,
  warning: <AlertTriangle size={20} aria-hidden="true" />, error: <XCircle size={20} aria-hidden="true" />,
  info: <Info size={20} aria-hidden="true" />, empty: <Inbox size={20} aria-hidden="true" />, unavailable: <CircleSlash size={20} aria-hidden="true" />,
};
const prefix: Record<StateKind, string> = { loading: "Carregando", success: "Sucesso", warning: "Atenção", error: "Erro", info: "Informação", empty: "Vazio", unavailable: "Indisponível" };

/**
 * One visual language for system states. Each state has an icon and a text label, never color alone.
 * Errors use role="alert"; loading and success use a polite status. It does not add a second live region
 * system: the shared toast (DemoProvider) keeps owning transient confirmations.
 */
export function StateMessage({ kind, title, children, action }: { kind: StateKind; title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="ds-state" data-kind={kind} role={kind === "error" ? "alert" : kind === "loading" || kind === "success" ? "status" : undefined}
    aria-busy={kind === "loading" || undefined}>
    {icons[kind]}
    <div><strong><span className="sr-only">{prefix[kind]}: </span>{title}</strong>{children && <p>{children}</p>}{action}</div>
  </div>;
}
