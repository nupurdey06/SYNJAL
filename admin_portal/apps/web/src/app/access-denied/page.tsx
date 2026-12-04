"use client";

import { ShieldX } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { CopyReference } from "@/components/ui/states";
import { devSignOut } from "@/hooks/useDevSession";
import { DEV_AUTH_BYPASS } from "@/lib/dev-auth";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/providers/AuthProvider";

export default function AccessDeniedPage() {
  const router = useRouter();
  const { deniedCode, deniedMessage, deniedCorrelationId } = useAuth();

  const explanation =
    deniedCode === "ACCOUNT_DEACTIVATED"
      ? "Your account has been deactivated. Contact your District Magistrate or Super Admin to reactivate access."
      : deniedCode === "NO_JURISDICTION"
        ? "No district jurisdiction has been assigned to this authority account. Contact your administrator."
        : deniedMessage ?? "Your account is not authorised to use the authority portal, or it has been deactivated. Contact your administrator.";

  return (
    <main className="flex min-h-screen items-center justify-center bg-surface px-4">
      <div className="max-w-md rounded-xl border border-line bg-white p-8 text-center shadow-sm">
        <ShieldX size={36} className="mx-auto text-danger" aria-hidden />
        <h1 className="mt-4 text-2xl font-bold text-navy">Access denied</h1>
        <p className="mt-2 text-sm text-muted">{explanation}</p>
        {deniedCorrelationId && (
          <div className="mt-3 flex justify-center">
            <CopyReference correlationId={deniedCorrelationId} />
          </div>
        )}
        <Button
          variant="secondary"
          className="mt-6"
          onClick={async () => {
            if (DEV_AUTH_BYPASS) devSignOut();
            else await supabase.auth.signOut();
            router.replace("/login");
          }}
        >
          Sign out
        </Button>
      </div>
    </main>
  );
}
