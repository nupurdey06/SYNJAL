"use client";

import { Moon, Sun } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DetailList } from "@/components/ui/DetailList";
import { PageHeader } from "@/components/ui/PageHeader";
import { useDistricts } from "@/hooks/useSchemes";
import { useTheme } from "@/hooks/useTheme";
import { roleLabel } from "@/lib/permissions";
import { useAuth } from "@/providers/AuthProvider";

export default function SettingsPage() {
  const { profile } = useAuth();
  const districts = useDistricts();
  const { theme, toggle } = useTheme();
  if (!profile) return null;

  const jurisdiction = profile.districtId
    ? (districts.data?.find((d) => d.id === profile.districtId)?.name ?? "Assigned district")
    : "All districts";

  return (
    <div className="space-y-6">
      <PageHeader title="Profile & Preferences" description="Your verified authority identity as returned by /auth/me." />

      <div className="rounded-xl border border-line bg-white p-5">
        <DetailList
          items={[
            ["Name", profile.fullName],
            ["Email", profile.email],
            ["Role", roleLabel(profile.role)],
            ["Jurisdiction", jurisdiction],
          ]}
        />
      </div>

      <section className="rounded-xl border border-line bg-white p-5">
        <h2 className="text-sm font-semibold text-ink">Appearance</h2>
        <p className="mt-1 text-xs text-muted">Choose light or dark contrast for the authority portal on this device.</p>
        <div className="mt-3">
          <Button variant="secondary" onClick={toggle}>
            {theme === "dark" ? <Sun size={16} aria-hidden /> : <Moon size={16} aria-hidden />}
            {theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
          </Button>
        </div>
      </section>

      <section className="rounded-xl border border-line bg-white p-5">
        <h2 className="text-sm font-semibold text-ink">Assigned permissions</h2>
        <p className="mt-1 text-xs text-muted">Display-only summary. The Express API enforces every permission independently.</p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {profile.permissions.map((perm) => (
            <Badge key={perm} tone="neutral">
              {perm}
            </Badge>
          ))}
        </div>
      </section>

      <p className="text-sm text-muted">To change your password, use &ldquo;Forgot password&rdquo; on the sign-in page.</p>
    </div>
  );
}
