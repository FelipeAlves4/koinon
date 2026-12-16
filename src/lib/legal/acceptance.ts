import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { resolvePending, type PendingDocument, type PendingRow } from "./pending";

export type PendingState = { state: "clear" } | { state: "pending"; documents: PendingDocument[] } | { state: "unavailable" };

/** O que o usuário ainda precisa aceitar. Falha fechada: se a consulta falhar, não se presume aceite. */
export const loadPendingLegal = cache(async function loadPendingLegal(): Promise<PendingState> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("legal_pending_documents");
  if (error || !Array.isArray(data)) return { state: "unavailable" };
  const { documents, unavailable } = resolvePending(data as PendingRow[]);
  if (unavailable) return { state: "unavailable" };
  return documents.length ? { state: "pending", documents } : { state: "clear" };
});

/**
 * Ponto único de exigência no servidor. Vale para qualquer login (senha ou Google): a exigência está
 * na página protegida, não no formulário de entrada, então nenhum provedor a contorna.
 */
export async function requireLegalAcceptance(): Promise<void> {
  enforceLegalAcceptance(await loadPendingLegal());
}

/**
 * Mesma exigência, sobre um resultado já buscado. Permite iniciar `loadPendingLegal()` em paralelo
 * com a leitura da sessão (a consulta usa o próprio token da requisição, não depende do usuário já
 * resolvido) e só decidir depois, na mesma ordem de antes: sessão primeiro, aceite depois.
 */
export function enforceLegalAcceptance(pending: PendingState): void {
  if (pending.state !== "clear") redirect("/aceite");
}
