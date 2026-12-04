"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { ErrorState } from "@/components/ui/states";
import { useAuth } from "@/providers/AuthProvider";

function PortalGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const { authenticated, loading, denied, deniedCode, profileError, profileErrorCorrelationId, profile } = useAuth();

  useEffect(() => {
    if (loading) return;
    if (!authenticated) {
      const qs = search.toString();
      const target = qs ? `${pathname}?${qs}` : pathname;
      const next = target && target !== "/" ? `?next=${encodeURIComponent(target)}` : "";
      router.replace(`/login${next}`);
    } else if (denied && deniedCode !== "ACCOUNT_DEACTIVATED") {
      router.replace("/access-denied");
    }
  }, [loading, authenticated, denied, deniedCode, pathname, search, router]);

  if (!loading && authenticated && profileError) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <ErrorState
          message={profileError}
          correlationId={profileErrorCorrelationId ?? undefined}
          onRetry={() => window.location.reload()}
        />
      </div>
    );
  }

  if (loading || !authenticated || !profile) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-muted">Loading…</div>;
  }

  return <AppShell>{children}</AppShell>;
}

// UX-only gate. The API independently verifies the token on every protected request.
export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center text-sm text-muted">Loading…</div>}>
      <PortalGuard>{children}</PortalGuard>
    </Suspense>
  );
}
