import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Only for the local MCP test (npm run test:mcp-local), so the live-mode build doesn't overwrite the normal build.
  ...(process.env.STAMPUDU_DIST_DIR ? { distDir: process.env.STAMPUDU_DIST_DIR } : {}),
};

export default nextConfig;
