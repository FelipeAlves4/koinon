// Sobe `next dev` ligado ao backend SINTÉTICO (audit-backend.mjs) para auditoria visual local.
// Uso: node scripts/ux/audit-app.mjs   (porta 3100). Sobrepõe o .env: nada remoto é contatado.
// NODE_TLS_REJECT_UNAUTHORIZED=0 vale só para este processo, por causa do certificado autoassinado em loopback.
import { spawn } from "node:child_process";

await import("./audit-backend.mjs");
const env = {
  ...process.env,
  NEXT_PUBLIC_SUPABASE_URL: "https://localhost:54329",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "synthetic",
  NEXT_PUBLIC_FIREBASE_AUTH_ENABLED: "false",
  BACKEND_API_BASE_URL: "http://127.0.0.1:54330",
  FIREBASE_AUTH_ENABLED: "false",
  NODE_TLS_REJECT_UNAUTHORIZED: "0",
  NEXT_TELEMETRY_DISABLED: "1",
  KOINON_WHATSAPP_CENTER_UI_ENABLED: process.env.KOINON_WHATSAPP_CENTER_UI_ENABLED ?? "true",
  KOINON_WHATSAPP_CAMPAIGN_DRAFTS_ENABLED: process.env.KOINON_WHATSAPP_CAMPAIGN_DRAFTS_ENABLED ?? "true",
  KOINON_WHATSAPP_CAMPAIGN_AUTHORIZATION_ENABLED: "false",
};
const next = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", "3100"], { env, stdio: "inherit" });
next.on("exit", (code) => process.exit(code ?? 0));
