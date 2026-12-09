import { FirebaseSessionSync } from "@/components/firebase-session-sync";
import { firebaseCookieToken } from "@/lib/auth/principal";

export default async function PlatformLayout({ children }: { children: React.ReactNode }) {
  return <>{await firebaseCookieToken() && <FirebaseSessionSync/>}{children}</>;
}
