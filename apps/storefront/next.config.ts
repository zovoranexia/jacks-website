import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { config as loadEnv } from "dotenv";
import path from "node:path";

// Single root .env for the whole monorepo (Next only reads .env files inside the app dir by default).
loadEnv({ path: path.resolve(__dirname, "../../.env") });

const apiInternal = process.env.API_INTERNAL_URL ?? "http://localhost:4000/api/v1";
const apiOrigin = new URL(apiInternal).origin;

const nextConfig: NextConfig = {
  // Docker images ship Next's self-contained server (NEXT_STANDALONE=1 is set only by infra/docker/Dockerfile;
  // local builds keep the default output because standalone tracing creates symlinks that need admin rights on Windows).
  ...(process.env.NEXT_STANDALONE === "1" ? { output: "standalone" as const, outputFileTracingRoot: path.resolve(__dirname, "../..") } : {}),
  reactStrictMode: true,
  poweredByHeader: false,
  env: {
    // Browser calls go to the same origin and are proxied below: no CORS, and the httpOnly
    // refresh cookie (scoped to /api/v1/auth) belongs to the storefront origin.
    NEXT_PUBLIC_API_BASE: "/api/v1",
  },
  async rewrites() {
    return [{ source: "/api/v1/:path*", destination: `${apiOrigin}/api/v1/:path*` }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default createNextIntlPlugin("./src/i18n/request.ts")(nextConfig);
