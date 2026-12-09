"use client";

import { useEffect } from "react";
import { onIdTokenChanged, signOut } from "firebase/auth";
import { getFirebaseAuth } from "@/lib/firebase/client";
import { exchangeSession, TERMINAL_SESSION_ERRORS } from "@/lib/firebase/session-exchange";

// getIdToken() only refreshes within five minutes of expiry, so check more often.
const CHECK_EVERY_MS = 4 * 60_000;

/** Keeps the HttpOnly cookie in step with the SDK while a Firebase session is in use. */
export function FirebaseSessionSync() {
  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!auth) return;
    // A full reload is intended: it drops every server-rendered view of the old session.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    const leave = () => window.location.assign("/login?error=session");
    const unsubscribe = onIdTokenChanged(auth, async user => {
      if (!user) {
        await fetch("/api/auth/firebase/session", { method: "DELETE", credentials: "same-origin" }).catch(() => undefined);
        leave();
        return;
      }
      const result = await exchangeSession(user, fetch.bind(window), true);
      // Outages keep the current cookie until it expires; the server stays authoritative.
      if (!result.ok && TERMINAL_SESSION_ERRORS.has(result.error)) { await signOut(auth); leave(); }
    });
    const refresh = () => { void auth.currentUser?.getIdToken().catch(() => undefined); };
    const timer = window.setInterval(refresh, CHECK_EVERY_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => { unsubscribe(); window.clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, []);
  return null;
}
