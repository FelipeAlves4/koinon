import { notFound, redirect } from "next/navigation";
import { AccountLinkingCard } from "@/components/account-linking-card";
import { AreaShell } from "@/components/area-shell";
import { getAreaContext } from "@/lib/area-data";
import { firebaseSessionEnabled } from "@/lib/auth/firebase-session";
import { getSessionUser } from "@/lib/auth/session";
import { configuredFirebaseProviders } from "@/lib/firebase/client";

export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const providers = configuredFirebaseProviders();
  if (!firebaseSessionEnabled() || !providers.length) notFound();
  const context = await getAreaContext();
  // Linking starts from the existing Supabase account only.
  if (!context || (await getSessionUser())?.provider !== "supabase") redirect("/area");
  return <AreaShell context={context} module="conta"><AccountLinkingCard providers={providers}/></AreaShell>;
}
