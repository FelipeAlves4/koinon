import Link from "next/link";
import { LEGAL_LIST } from "@/legal/registry";
import { CookiePreferencesButton } from "./cookie-preferences-button";

/** Links legais em rodapés e telas de acesso. Sempre públicos. */
export function LegalLinks({ className = "legal-links" }: { className?: string }) {
  return <nav className={className} aria-label="Documentos legais">
    {LEGAL_LIST.map(item => <Link key={item.slug} className="text-link" href={item.route}>{item.short}</Link>)}
    <CookiePreferencesButton/>
  </nav>;
}
