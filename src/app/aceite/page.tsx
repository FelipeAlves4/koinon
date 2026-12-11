import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AcceptanceCard } from "@/components/legal/acceptance-card";
import { getSessionUser } from "@/lib/auth/session";
import { loadPendingLegal } from "@/lib/legal/acceptance";
import { safeNextPath } from "@/lib/firebase/session-exchange";
import { signOut } from "@/app/login/actions";
import { acceptLegalDocuments } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Aceite dos documentos", robots: { index: false } };

export default async function AcceptPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  await connection();
  const { error, next } = await searchParams;
  if (!(await getSessionUser())) redirect("/login?error=session");
  const pending = await loadPendingLegal();
  const target = safeNextPath(next);
  if (pending.state === "clear") redirect(target);
  return <AcceptanceCard documents={pending.state === "pending" ? pending.documents : []} unavailable={pending.state === "unavailable"} error={error}
    next={next && target !== "/area" ? target : undefined} action={acceptLegalDocuments} signOutAction={signOut}/>;
}
