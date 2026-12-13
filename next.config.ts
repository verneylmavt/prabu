import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir: process.env.TB_NEXT_DIR || ".next",
  agentRules: false,
  experimental: { agentUpgrade: false },
  devIndicators: false,
  poweredByHeader: false,
  outputFileTracingExcludes: {
    "/*": ["./.data/**/*"],
    "next-server": ["./.data/**/*"],
  },
};

export default nextConfig;
