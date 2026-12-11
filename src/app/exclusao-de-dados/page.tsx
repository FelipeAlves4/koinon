import type { Metadata } from "next";
import Link from "next/link";
import { LegalDocumentPage } from "@/components/legal/legal-document-page";

export const metadata: Metadata = { title: "Exclusão de dados e direitos do titular" };

export default async function Page({ searchParams }: { searchParams: Promise<{ versao?: string }> }) {
  const { versao } = await searchParams;
  return <LegalDocumentPage slug="data_deletion" requestedVersion={versao}>
    <section aria-labelledby="pedido-conta">
      <h2 id="pedido-conta">Abrir um pedido pela sua conta</h2>
      <p>Entre na sua conta e acesse <Link className="text-link" href="/meus-dados">Meus dados e privacidade</Link> para abrir e acompanhar pedidos.</p>
    </section>
  </LegalDocumentPage>;
}
