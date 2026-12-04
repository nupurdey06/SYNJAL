import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

async function loadDevAuth(env: Record<string, string>) {
  vi.resetModules();
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  return import("../src/lib/dev-auth");
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("dev auth bypass gating", () => {
  it("is off by default", async () => {
    const m = await loadDevAuth({ NODE_ENV: "development", NEXT_PUBLIC_ENABLE_DEV_AUTH_BYPASS: "" });
    expect(m.DEV_AUTH_BYPASS).toBe(false);
    expect(m.DEV_LOGIN).toBeNull();
  });
  it("turns on only in non-production with the exact flag", async () => {
    const on = await loadDevAuth({ NODE_ENV: "development", NEXT_PUBLIC_ENABLE_DEV_AUTH_BYPASS: "true" });
    expect(on.DEV_AUTH_BYPASS).toBe(true);
    expect(on.DEV_LOGIN).not.toBeNull();
    const loose = await loadDevAuth({ NODE_ENV: "development", NEXT_PUBLIC_ENABLE_DEV_AUTH_BYPASS: "1" });
    expect(loose.DEV_AUTH_BYPASS).toBe(false);
  });
  it("is always off in production, even with the flag, and exposes no credentials", async () => {
    const m = await loadDevAuth({ NODE_ENV: "production", NEXT_PUBLIC_ENABLE_DEV_AUTH_BYPASS: "true" });
    expect(m.DEV_AUTH_BYPASS).toBe(false);
    expect(m.DEV_LOGIN).toBeNull();
  });
});

describe("apiFetch authorisation header", () => {
  const signOut = vi.fn();
  const refreshSession = vi.fn().mockResolvedValue({ error: { message: "no" } });
  const getSession = vi.fn().mockResolvedValue({ data: { session: { access_token: "real-supabase-token" } } });
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    signOut.mockClear();
    refreshSession.mockClear();
    getSession.mockClear();
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.doMock("../src/lib/supabase", () => ({ supabase: { auth: { getSession, signOut, refreshSession } } }));
  });

  const ok = () => new Response(JSON.stringify({ success: true, data: { hi: 1 } }), { status: 200 });
  const unauthorised = () =>
    new Response(JSON.stringify({ success: false, statusCode: 401, errorCode: "INVALID_TOKEN", message: "x" }), { status: 401 });
  const sentAuth = () => (fetchMock.mock.calls[0]?.[1] as RequestInit).headers as Headers;

  it("normal mode sends the Supabase access token", async () => {
    await loadDevAuth({ NODE_ENV: "development", NEXT_PUBLIC_ENABLE_DEV_AUTH_BYPASS: "" });
    fetchMock.mockResolvedValue(ok());
    const { apiFetch } = await import("../src/lib/api-client");
    await apiFetch("/auth/me");
    expect(sentAuth().get("Authorization")).toBe("Bearer real-supabase-token");
  });

  it("bypass mode sends only the dev marker and never touches the Supabase session", async () => {
    await loadDevAuth({ NODE_ENV: "development", NEXT_PUBLIC_ENABLE_DEV_AUTH_BYPASS: "true" });
    fetchMock.mockResolvedValue(ok());
    const { apiFetch } = await import("../src/lib/api-client");
    await apiFetch("/auth/me");
    expect(sentAuth().get("Authorization")).toBe("Bearer synjal-dev-bypass");
    expect(getSession).not.toHaveBeenCalled();
  });

  it("bypass mode surfaces a 401 as an error without signing out or refreshing", async () => {
    await loadDevAuth({ NODE_ENV: "development", NEXT_PUBLIC_ENABLE_DEV_AUTH_BYPASS: "true" });
    fetchMock.mockResolvedValue(unauthorised());
    const { apiFetch } = await import("../src/lib/api-client");
    await expect(apiFetch("/auth/me")).rejects.toMatchObject({ statusCode: 401, errorCode: "DEV_BYPASS_REJECTED" });
    expect(signOut).not.toHaveBeenCalled();
    expect(refreshSession).not.toHaveBeenCalled();
  });

  it("normal mode signs out when the session cannot be refreshed after a 401", async () => {
    await loadDevAuth({ NODE_ENV: "development", NEXT_PUBLIC_ENABLE_DEV_AUTH_BYPASS: "" });
    fetchMock.mockResolvedValue(unauthorised());
    vi.stubGlobal("window", { location: { assign: vi.fn() } });
    const { apiFetch } = await import("../src/lib/api-client");
    await expect(apiFetch("/auth/me")).rejects.toMatchObject({ errorCode: "SESSION_EXPIRED" });
    expect(signOut).toHaveBeenCalledOnce();
  });

  it("maps 403 to a forbidden ApiError without logging out", async () => {
    await loadDevAuth({ NODE_ENV: "development", NEXT_PUBLIC_ENABLE_DEV_AUTH_BYPASS: "" });
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ success: false, statusCode: 403, errorCode: "FORBIDDEN", message: "no" }), { status: 403 }));
    const { apiFetch } = await import("../src/lib/api-client");
    await expect(apiFetch("/x")).rejects.toMatchObject({ isForbidden: true });
    expect(signOut).not.toHaveBeenCalled();
  });
});
