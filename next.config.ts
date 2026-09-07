import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Release ZIPs are uploaded through a server action — raise the body cap
  // (internal tool; builds are typically < 200 MB).
  experimental: {
    serverActions: {
      bodySizeLimit: "500mb",
    },
  },
  // For Docker/standalone deploys, add `output: "standalone"` and run
  // `node .next/standalone/server.js` (see README → Deployment).
};

export default nextConfig;
