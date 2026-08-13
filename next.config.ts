import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // better-sqlite3 is a native module: keep it out of the bundler.
  serverExternalPackages: ["better-sqlite3"],
  eslint: {
    // Lint is run explicitly via `npm run lint`; don't fail the demo build on style.
    ignoreDuringBuilds: true,
  },
};

export default nextConfig;
