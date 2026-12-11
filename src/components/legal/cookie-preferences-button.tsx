"use client";
import { OPEN_PREFERENCES_EVENT } from "@/lib/consent/consent";

export function CookiePreferencesButton({ className = "text-link" }: { className?: string }) {
  return <button type="button" className={className} onClick={() => window.dispatchEvent(new Event(OPEN_PREFERENCES_EVENT))}>Preferências de cookies</button>;
}
