// DEVELOPMENT-ONLY mock Super Admin mode. Holds no credentials and no identity: the API builds the mock user
// itself and only when it is also running with NODE_ENV=development and ENABLE_DEV_AUTH_BYPASS=true.
// `process.env.NODE_ENV` is inlined at build time, so in production builds this is the constant `false`.
export const DEV_AUTH_BYPASS: boolean =
  process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_ENABLE_DEV_AUTH_BYPASS === "true";

// Marker that tells the API to use its dev path. It is not a secret and grants nothing if the API bypass is off.
export const DEV_BYPASS_TOKEN = "synjal-dev-bypass";

export const DEV_BYPASS_WARNING =
  "⚠️ SYNJAL DEV AUTH BYPASS is ON: Supabase sign-in is skipped and the API is asked to treat you as a mock Super Admin. Development only.";

// Fixed dev-only login for the bypass mode. This is a UX gate only: the API independently decides whether to honour the
// mock identity (NODE_ENV=development + ENABLE_DEV_AUTH_BYPASS=true + localhost). In production DEV_AUTH_BYPASS is the
// constant `false`, so this object is dead code and is removed from the bundle. NEVER reuse this password anywhere real.
export const DEV_LOGIN: { email: string; password: string } | null = DEV_AUTH_BYPASS
  ? { email: "xyz@gmail.com", password: "Synjal@Dev123" }
  : null;
