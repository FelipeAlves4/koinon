"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setConsent } from "@/app/area/pessoas/actions";

const label = { acolhimento: "Acolhimento", eventos: "Eventos", comunicados: "Comunicados" };

export function ConsentControl({ personId, organizationId, purpose, allowed, recordedAt, archived }: { personId: string; organizationId: string; purpose: keyof typeof label; allowed: boolean; recordedAt: string | null; archived: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const submit = () => start(async () => {
    setError(""); setSuccess("");
    const form = new FormData(); form.set("personId", personId); form.set("organizationId", organizationId); form.set("purpose", purpose); form.set("allowed", String(!allowed));
    try { await setConsent(form); setSuccess(allowed ? "Autorização revogada." : "Autorização registrada."); router.refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível alterar a preferência."); }
  });
  return <div className="people-v2-consent"><div><strong>{label[purpose]}</strong><span>{allowed ? "Autorizado" : "Não autorizado"}{recordedAt ? ` · registrado em ${new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(recordedAt))}` : ""}</span></div><button className="button button-secondary button-sm" type="button" disabled={pending || (archived && !allowed)} onClick={submit}>{pending ? "Salvando…" : allowed ? "Revogar" : "Autorizar"}</button>{error && <p role="alert">{error}</p>}{success && <p role="status">{success}</p>}</div>;
}
