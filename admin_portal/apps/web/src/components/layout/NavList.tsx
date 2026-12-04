"use client";

import * as Tooltip from "@radix-ui/react-tooltip";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { navGroups } from "@/lib/nav";
import { can } from "@/lib/permissions";
import { useAuth } from "@/providers/AuthProvider";
import { cn } from "@/lib/cn";

interface NavListProps {
  collapsed?: boolean;
  onNavigate?: () => void;
}

export function NavList({ collapsed = false, onNavigate }: NavListProps) {
  const pathname = usePathname();
  const { profile } = useAuth();
  const groups = navGroups
    .map((g) => ({ ...g, items: g.items.filter((i) => can(profile, i.permission)) }))
    .filter((g) => g.items.length > 0);
  return (
    <Tooltip.Provider delayDuration={150}>
      <nav aria-label="Primary" className="flex-1 space-y-5 overflow-y-auto px-3 py-2">
        {groups.map((group) => (
          <div key={group.label}>
            <p className={cn("px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-mint/60", collapsed && "sr-only")}>
              {group.label}
            </p>
            <ul className="space-y-1">
              {group.items.map(({ label, href, icon: Icon }) => {
                const active = pathname === href || pathname.startsWith(`${href}/`);
                const link = (
                  <Link
                    href={href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-mint",
                      active ? "bg-brand text-white" : "text-mint hover:bg-white/10",
                      collapsed && "justify-center",
                    )}
                  >
                    <Icon size={18} aria-hidden />
                    <span className={cn(collapsed && "sr-only")}>{label}</span>
                  </Link>
                );
                return (
                  <li key={href}>
                    {collapsed ? (
                      <Tooltip.Root>
                        <Tooltip.Trigger asChild>{link}</Tooltip.Trigger>
                        <Tooltip.Portal>
                          <Tooltip.Content side="right" sideOffset={8} className="z-50 rounded-md bg-navy px-2.5 py-1.5 text-xs text-white">
                            {label}
                          </Tooltip.Content>
                        </Tooltip.Portal>
                      </Tooltip.Root>
                    ) : (
                      link
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </Tooltip.Provider>
  );
}
