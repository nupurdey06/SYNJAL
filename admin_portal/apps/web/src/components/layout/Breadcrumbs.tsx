"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { labelForSegment } from "@/lib/nav";

const titleCase = (s: string) => s.replace(/-/g, " ").replace(/^\w/, (c) => c.toUpperCase());

export function Breadcrumbs() {
  const segments = usePathname().split("/").filter(Boolean);
  const crumbs = segments.map((seg, i) => {
    const href = `/${segments.slice(0, i + 1).join("/")}`;
    return { href, label: labelForSegment(href) ?? titleCase(decodeURIComponent(seg)) };
  });

  return (
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="flex items-center gap-1 text-sm text-muted">
        {crumbs.map((c, i) => (
          <li key={c.href} className="flex min-w-0 items-center gap-1">
            {i > 0 && <ChevronRight size={14} aria-hidden />}
            {i === crumbs.length - 1 ? (
              <span aria-current="page" className="truncate font-medium text-navy">{c.label}</span>
            ) : (
              <Link href={c.href} className="truncate hover:text-forest">{c.label}</Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
