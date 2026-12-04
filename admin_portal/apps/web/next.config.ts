import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import type { NextConfig } from "next";

// The monorepo keeps one root .env. Expose ONLY browser-safe NEXT_PUBLIC_* values
// to the web app so server-side secrets (service role, Brevo) never reach it.
try {
  const root = parseEnv(readFileSync(resolve(__dirname, "../../.env"), "utf8"));
  for (const [key, value] of Object.entries(root)) {
    if (key.startsWith("NEXT_PUBLIC_") && process.env[key] === undefined && value !== undefined) {
      process.env[key] = value;
    }
  }
} catch {
  // No root .env (e.g. CI); rely on the real environment.
}

// Fail the build/start if the dev-only auth bypass flag leaks into a production environment.
if (process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_ENABLE_DEV_AUTH_BYPASS === "true") {
  throw new Error("NEXT_PUBLIC_ENABLE_DEV_AUTH_BYPASS must not be set in production. Refusing to build.");
}

// On Vercel production deploys, a missing/local API URL would ship a portal that cannot reach its backend; fail the deploy instead.
if (process.env.VERCEL_ENV === "production" && /localhost|127\.0\.0\.1/.test(process.env.NEXT_PUBLIC_API_BASE_URL ?? "localhost")) {
  throw new Error("NEXT_PUBLIC_API_BASE_URL must be set to the deployed API URL (https://.../api/v1) in Vercel.");
}

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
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
