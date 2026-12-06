import type { NextConfig } from "next";

const config: NextConfig = {
  devIndicators: false,
  // Keep Vercel's normal framework build unless a self-hosted image opts in.
  ...(process.env.KOINON_STANDALONE === "true" ? { output: "standalone" as const } : {}),
};

export default config;
