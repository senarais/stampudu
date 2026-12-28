import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Hanya untuk tes MCP lokal (npm run test:mcp-lokal), supaya build mode asli tidak menimpa build biasa.
  ...(process.env.STAMPUDU_DIST_DIR ? { distDir: process.env.STAMPUDU_DIST_DIR } : {}),
};

export default nextConfig;
