import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";
import "@fontsource-variable/geist";
import "@fontsource-variable/fraunces";
import "./globals.css";
import "./workspace.css";
import "./design-system.css";
import "./legal.css";
import { CookieConsent } from "@/components/legal/cookie-consent";
import "./salmo23-brand.css";
import "./salmo23-refresh.css";
export const metadata: Metadata = {
  applicationName: BRAND.name,
  title: { default: `${BRAND.name} — ${BRAND.tagline}`, template: `%s · ${BRAND.name}` },
  description: BRAND.description,
  openGraph: { siteName: BRAND.name, title: `${BRAND.name} — ${BRAND.tagline}`, description: BRAND.description, locale: "pt_BR", type: "website" },
};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="pt-BR" data-scroll-behavior="smooth"><body>{children}<CookieConsent/></body></html>}
