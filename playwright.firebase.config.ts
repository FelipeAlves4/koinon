// Firebase UI in a controlled environment: Firebase, Flask and Supabase are mocks.
// This is not provider homologation.
import { defineConfig, devices } from "@playwright/test";

const channel = process.env.KOINON_BROWSER_CHANNEL;
const fixture = "http://127.0.0.1:4700";

export default defineConfig({
  testDir: "./e2e-firebase",
  timeout: 90_000,
  expect: { timeout: 20_000 },
  workers: 1,
  use: { baseURL: "http://localhost:3100", channel },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel } },
    { name: "mobile", use: { ...devices["Pixel 7"], channel } },
  ],
  webServer: [
    { command: "node e2e-firebase/fixture-server.mjs", url: `${fixture}/health`, reuseExistingServer: false },
    {
      command: "npx next dev --port 3100",
      url: "http://localhost:3100/login",
      reuseExistingServer: false,
      timeout: 180_000,
      env: {
        NEXT_PUBLIC_SUPABASE_URL: fixture,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "synthetic",
        BACKEND_API_BASE_URL: fixture,
        FIREBASE_AUTH_ENABLED: "true",
        NEXT_PUBLIC_FIREBASE_AUTH_ENABLED: "true",
        NEXT_PUBLIC_FIREBASE_API_KEY: "synthetic-api-key",
        NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "koinon-mock.firebaseapp.com",
        NEXT_PUBLIC_FIREBASE_PROJECT_ID: "koinon-mock",
        NEXT_PUBLIC_FIREBASE_APP_ID: "1:0:web:mock",
        NEXT_PUBLIC_FIREBASE_AUTH_PROVIDERS: "google,facebook,password",
        KOINON_APP_ORIGIN: "http://localhost:3100",
        KOINON_AI_CONNECT_ENABLED: "false",
      },
    },
  ],
});
