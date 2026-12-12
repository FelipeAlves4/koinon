import { notFound } from "next/navigation";
import { AcceptanceCard } from "@/components/legal/acceptance-card";
import { previewAccept, previewSignOut } from "./actions";
import { previewDocuments } from "./fixture";

export const metadata = { title: "Prévia do aceite", robots: { index: false } };

/** Somente desenvolvimento: componente real de aceite com dados sintéticos. Não registra aceite e não existe em produção. */
export default async function AcceptPreview({ searchParams }: { searchParams: Promise<{ error?: string; done?: string; signedout?: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { error, done, signedout } = await searchParams;
  return <>
    {(done || signedout) && <p role="status" className="settings-callout" style={{ margin: 0, padding: 12, textAlign: "center" }}>Prévia: {done ? "as duas marcações foram aceitas pelo formulário. Nada foi registrado." : "saída simulada. Nada foi alterado."}</p>}
    <AcceptanceCard documents={previewDocuments()} error={error} action={previewAccept} signOutAction={previewSignOut}/>
  </>;
}
