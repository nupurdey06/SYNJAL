"use client";

import { useState } from "react";
import { Breadcrumbs } from "./Breadcrumbs";
import { Footer } from "./Footer";
import { MobileNav } from "./MobileNav";
import { Topbar } from "./Topbar";

export function AppShell({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  return (
    <div className="flex min-h-screen flex-col bg-surface">
      <Topbar onOpenMenu={() => setMobileOpen(true)} />
      <MobileNav open={mobileOpen} onOpenChange={setMobileOpen} />
      <div className="mx-auto w-full max-w-7xl px-4 pt-4 sm:px-6">
        <Breadcrumbs />
      </div>
      <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 py-5 sm:px-6">
        {children}
      </main>
      <Footer />
    </div>
  );
}
