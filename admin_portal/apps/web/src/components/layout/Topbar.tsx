"use client";

import * as Popover from "@radix-ui/react-popover";
import { ChevronDown, Menu, Moon, Sun } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useTheme } from "@/hooks/useTheme";
import { cn } from "@/lib/cn";
import { navGroups, type NavItem } from "@/lib/nav";
import { can } from "@/lib/permissions";
import { useAuth } from "@/providers/AuthProvider";
import { UserMenu } from "./UserMenu";

function HeaderDropdown({ label, items, pathname }: { label: string; items: NavItem[]; pathname: string }) {
  const [open, setOpen] = useState(false);
  const groupActive = items.some((i) => pathname === i.href || pathname.startsWith(`${i.href}/`));

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        className={cn(
          "inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-mint",
          groupActive ? "bg-brand text-white" : "text-mint hover:bg-white/10 hover:text-white",
        )}
      >
        {label}
        <ChevronDown size={14} aria-hidden />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={8}
          className="z-50 w-56 rounded-xl border border-line bg-white p-1.5 text-ink shadow-md focus:outline-none"
        >
          <ul className="space-y-0.5">
            {items.map(({ label: itemLabel, href, icon: Icon }) => {
              const active = pathname === href || pathname.startsWith(`${href}/`);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    onClick={() => setOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand",
                      active ? "bg-mint font-medium text-forest" : "text-ink hover:bg-surface",
                    )}
                  >
                    <Icon size={16} className="shrink-0 text-muted" aria-hidden />
                    <span>{itemLabel}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function Topbar({ onOpenMenu }: { onOpenMenu: () => void }) {
  const pathname = usePathname();
  const { profile } = useAuth();
  const { theme, toggle } = useTheme();

  const visibleGroups = navGroups
    .map((g) => ({ ...g, items: g.items.filter((i) => can(profile, i.permission)) }))
    .filter((g) => g.items.length > 0);
  const allVisible = visibleGroups.flatMap((g) => g.items);
  const flatMode = allVisible.length <= 4;

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <header data-forest-surface="true" className="sticky top-0 z-30 border-b border-white/10 bg-forest text-white">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenMenu}
            aria-label="Open menu"
            className="rounded-md p-2 text-mint hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-mint md:hidden"
          >
            <Menu size={20} aria-hidden />
          </button>
          <Link href="/dashboard" className="flex items-baseline gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-mint rounded">
            <span className="text-lg font-bold tracking-wide text-white">SYNJAL</span>
            <span className="hidden text-xs text-mint/80 sm:inline">Odisha Lift Irrigation</span>
          </Link>
        </div>

        <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
          {flatMode ? (
            allVisible.map(({ label, href }) => (
              <Link
                key={href}
                href={href}
                aria-current={isActive(href) ? "page" : undefined}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-mint",
                  isActive(href) ? "bg-brand text-white" : "text-mint hover:bg-white/10 hover:text-white",
                )}
              >
                {label}
              </Link>
            ))
          ) : (
            <>
              <Link
                href="/dashboard"
                aria-current={isActive("/dashboard") ? "page" : undefined}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-mint",
                  isActive("/dashboard") ? "bg-brand text-white" : "text-mint hover:bg-white/10 hover:text-white",
                )}
              >
                Overview
              </Link>
              {visibleGroups.map((group) => {
                const items = group.items.filter((i) => i.href !== "/dashboard");
                if (items.length === 0) return null;
                if (items.length === 1) {
                  const single = items[0]!;
                  return (
                    <Link
                      key={single.href}
                      href={single.href}
                      aria-current={isActive(single.href) ? "page" : undefined}
                      className={cn(
                        "rounded-lg px-3 py-1.5 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-mint",
                        isActive(single.href) ? "bg-brand text-white" : "text-mint hover:bg-white/10 hover:text-white",
                      )}
                    >
                      {single.label}
                    </Link>
                  );
                }
                return <HeaderDropdown key={group.label} label={group.label} items={items} pathname={pathname} />;
              })}
            </>
          )}
        </nav>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggle}
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            aria-pressed={theme === "dark"}
            title={theme === "dark" ? "Light theme" : "Dark theme"}
            className="rounded-lg p-2 text-mint transition hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-mint"
          >
            {theme === "dark" ? <Sun size={18} aria-hidden /> : <Moon size={18} aria-hidden />}
          </button>
          <UserMenu />
        </div>
      </div>
    </header>
  );
}
