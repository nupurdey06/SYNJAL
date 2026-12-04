"use client";

import Link from "next/link";
import { can } from "@/lib/permissions";
import { useAuth } from "@/providers/AuthProvider";

const FOOTER_LINKS = [
  { label: "Dashboard", href: "/dashboard" },
  { label: "Requests", href: "/irrigation-requests", permission: "requests:read" },
  { label: "Reports", href: "/reports", permission: "reports:read" },
  { label: "Audit Logs", href: "/audit-logs", permission: "audit_logs:read" },
  { label: "Profile", href: "/settings" },
] as const;

export function Footer() {
  const { profile } = useAuth();
  const visible = FOOTER_LINKS.filter((l) => can(profile, "permission" in l ? l.permission : undefined));

  return (
    <footer className="border-t border-line bg-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 text-xs text-muted sm:px-6">
        <p>SYNJAL Authority Portal · Department of Water Resources, Odisha</p>
        <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-4">
          {visible.map((link) => (
            <Link key={link.href} href={link.href} className="hover:text-forest hover:underline">
              {link.label}
            </Link>
          ))}
          <span className="text-muted/70">IST (UTC+05:30)</span>
        </nav>
      </div>
    </footer>
  );
}
