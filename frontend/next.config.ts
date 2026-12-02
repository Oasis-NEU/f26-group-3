import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // e2e runs its own dev server (see playwright.config.ts) and must not share .next with yours.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  /* config options here */
  experimental: {
    agentFeedback: true,
    agentUpgrade: "security",
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    // An empty package-lock.json at the repo root makes Next guess the wrong
    // workspace root; pin it to this app.
    root: path.join(__dirname),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
