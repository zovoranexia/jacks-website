import type { NextConfig } from "next";
import { config as loadEnv } from "dotenv";
import path from "node:path";

loadEnv({ path: path.resolve(__dirname, "../../.env") });

const apiInternal = process.env.API_INTERNAL_URL ?? "http://localhost:4000/api/v1";
const apiOrigin = new URL(apiInternal).origin;

const nextConfig: NextConfig = {
  // Docker images ship Next's self-contained server (NEXT_STANDALONE=1 is set only by infra/docker/Dockerfile;
  // local builds keep the default output because standalone tracing creates symlinks that need admin rights on Windows).
  ...(process.env.NEXT_STANDALONE === "1" ? { output: "standalone" as const, outputFileTracingRoot: path.resolve(__dirname, "../..") } : {}),
  reactStrictMode: true,
  poweredByHeader: false,
  env: { NEXT_PUBLIC_API_BASE: "/api/v1", NEXT_PUBLIC_STOREFRONT_URL: process.env.NEXT_PUBLIC_STOREFRONT_URL ?? "http://localhost:3000" },
  // Same-origin proxy: no CORS, and the Backoffice's httpOnly refresh cookie belongs to the Backoffice's own origin.
  async rewrites() {
    return [{ source: "/api/v1/:path*", destination: `${apiOrigin}/api/v1/:path*` }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" }, // never embeddable: clickjacking protection for an admin tool
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
    ];
  },
};

export default nextConfig;
