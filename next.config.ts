import type { NextConfig } from "next";
import { securityHeaders } from "./src/lib/security-headers";

const apiUrl = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") ?? "http://localhost:4851";

const nextConfig: NextConfig = {
  // Photos and videos uploaded in the admin panel are served from this origin.
  async rewrites() {
    return [{ source: "/media/:id", destination: `${apiUrl}/api/media/:id` }];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  cacheComponents: true,
  partialPrefetching: true,
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  agentRules: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
