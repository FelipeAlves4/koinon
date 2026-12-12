import { defineConfig, devices } from "@playwright/test";
import { COOKIES_0_1_0 } from "./src/legal/documents/cookies";

// LEGAL 01: o banner de cookies é fixo e, no celular, cobre a navegação inferior até a pessoa escolher. As suítes que
// não tratam de cookies partem de um navegador que já escolheu (opcionais recusados); legal-01.spec.ts limpa isso.
const consent = encodeURIComponent(JSON.stringify({ v: COOKIES_0_1_0.version, p: 0, t: "2026-12-11T00:00:00.000Z" }));
const decided = { cookies: [{ name: "s23_consent", value: consent, domain: "localhost", path: "/", expires: Math.floor(Date.now() / 1000) + 30 * 86400, httpOnly: false, secure: false, sameSite: "Lax" as const }], origins: [] };
export default defineConfig({testDir:"./tests",timeout:60000,use:{baseURL:"http://localhost:3000",...devices["Desktop Chrome"],storageState:decided},webServer:{command:"npm run dev",url:"http://localhost:3000",reuseExistingServer:true,timeout:120000}});
