"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "@/hooks/useTheme";

export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  const { theme, toggle } = useTheme();
  return (
    <main id="main" className="flex min-h-screen flex-col items-center justify-center bg-surface px-4 py-10">
      <div className="w-full max-w-sm rounded-xl border border-line bg-white p-6 sm:p-7">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-sm font-bold tracking-wide text-forest">SYNJAL</p>
            <p className="text-[11px] text-muted">Odisha Lift Irrigation Portal</p>
          </div>
          <button
            type="button"
            onClick={toggle}
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            aria-pressed={theme === "dark"}
            className="rounded-lg p-1.5 text-muted hover:bg-mint hover:text-forest focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            {theme === "dark" ? <Sun size={16} aria-hidden /> : <Moon size={16} aria-hidden />}
          </button>
        </div>

        <h1 className="mt-5 text-xl font-bold text-navy">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
        <div className="mt-5">{children}</div>
      </div>
    </main>
  );
}
