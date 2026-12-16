import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { getFirebaseSession } from "./principal";

/** The signed-in person, whatever the provider. `id` is the canonical UUID. */
export type SessionUser = {
  id: string;
  email: string | null;
  provider: "supabase" | "firebase";
  accessToken: () => Promise<string | null>;
};

/** `cache`: layout e página compartilham a resposta dentro da mesma renderização, nunca entre pedidos. */
export const getSessionUser = cache(async function getSessionUser(): Promise<SessionUser | null> {
  const firebase = await getFirebaseSession();
  // A Firebase cookie selects Firebase: both logins clear the other provider, and
  // an invalid Firebase session never silently falls back to another account.
  if (firebase.state !== "none") {
    if (firebase.state !== "active") return null;
    return { id: firebase.userId, email: firebase.email, provider: "firebase", accessToken: async () => firebase.accessToken };
  }
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user || user.is_anonymous) return null;
  return {
    id: user.id, email: user.email ?? null, provider: "supabase",
    accessToken: async () => {
      const { data, error: sessionError } = await supabase.auth.getSession();
      return sessionError ? null : data.session?.access_token ?? null;
    },
  };
});
