import { useId, type ReactElement, cloneElement } from "react";

/**
 * Label + control + help + error wired together (for/id, aria-describedby, aria-invalid).
 * Controls keep the existing classes (`field`, `select`, `textarea`); native selects stay native (UX-CONTRACT).
 */
export function Field({ label, help, error, children }: { label: string; help?: string; error?: string; children: ReactElement<{ id?: string; "aria-describedby"?: string; "aria-invalid"?: boolean }> }) {
  const id = useId();
  const describedBy = [help && `${id}-help`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
  return <div className="form-field">
    <label htmlFor={id}>{label}</label>
    {cloneElement(children, { id, "aria-describedby": describedBy, "aria-invalid": error ? true : undefined })}
    {help && <span id={`${id}-help`} className="field-help">{help}</span>}
    {error && <span id={`${id}-error`} className="field-error" role="alert">{error}</span>}
  </div>;
}
