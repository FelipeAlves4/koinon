import type { Metadata } from "next";
import { LegalDocumentPage } from "@/components/legal/legal-document-page";

export const metadata: Metadata = { title: "Política de Privacidade" };

export default async function Page({ searchParams }: { searchParams: Promise<{ versao?: string }> }) {
  const { versao } = await searchParams;
  return <LegalDocumentPage slug="privacy" requestedVersion={versao}/>;
}
