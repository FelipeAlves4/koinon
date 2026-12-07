import { afterEach, expect, test, vi } from "vitest";
import { supabaseConfig } from "./config";

afterEach(() => vi.unstubAllEnvs());

test("local Supabase HTTP is confined to nonproduction loopback", () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "synthetic");
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
  expect(supabaseConfig()?.url).toBe("http://127.0.0.1:54321");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://supabase.example.test");
  expect(supabaseConfig()).toBeNull();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://localhost:54321");
  vi.stubEnv("NODE_ENV", "production");
  expect(supabaseConfig()).toBeNull();
});
