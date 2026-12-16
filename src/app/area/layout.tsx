import { Suspense } from "react";
import { AreaRouteLoading } from "@/components/area-route-loading";
import { AreaShellFrame } from "@/components/area-shell-frame";
import { FirebaseSessionSync } from "@/components/firebase-session-sync";
import { getShellContext } from "@/lib/area-data";
import { firebaseCookieToken } from "@/lib/auth/principal";

/** Carrega a moldura uma vez. Sem vínculo ativo, as próprias páginas mostram as telas de acesso. */
async function Shell({ children }: { children: React.ReactNode }) {
  const context = await getShellContext();
  return context ? <AreaShellFrame context={context}>{children}</AreaShellFrame> : <>{children}</>;
}

export default async function AreaLayout({ children }: { children: React.ReactNode }) {
  return <>{await firebaseCookieToken() && <FirebaseSessionSync/>}<Suspense fallback={<AreaRouteLoading/>}><Shell>{children}</Shell></Suspense></>;
}
