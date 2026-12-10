import { defineConfig, devices } from "@playwright/test";

// SOMENTE a validação de CI da homologação (homologation-validation.yml): roda contra a pilha koinon-hml real,
// pela origem HTTPS simulada do Tailscale. Sem webServer; a verificação TLS fica LIGADA (a CA da simulação é confiada pelo Chromium via NSS).
const origin = process.env.E2E_ORIGIN;
if (!origin?.startsWith("https://")) throw new Error("Defina E2E_ORIGIN com a origem HTTPS da homologação.");
export default defineConfig({
  testDir: "./tests",
  timeout: 90_000,
  workers: 1,
  retries: 0,
  outputDir: "test-results/hml-artifacts",
  reporter: [["list"], ["json", { outputFile: "test-results/hml-report.json" }]],
  use: { baseURL: origin, ...devices["Desktop Chrome"], ignoreHTTPSErrors: false, trace: "retain-on-failure", screenshot: "only-on-failure" },
});
