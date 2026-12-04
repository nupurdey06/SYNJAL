"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { NavList } from "./NavList";

export function MobileNav({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/50 md:hidden" />
        <Dialog.Content data-forest-surface="true" className="fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-forest text-white focus:outline-none md:hidden">
          <Dialog.Title className="sr-only">Navigation</Dialog.Title>
          <Dialog.Description className="sr-only">Portal navigation menu</Dialog.Description>
          <div className="flex h-16 items-center justify-between px-6">
            <span className="text-xl font-bold tracking-wide">SYNJAL</span>
            <Dialog.Close aria-label="Close menu" className="rounded-md p-1 text-mint hover:bg-white/10">
              <X size={20} aria-hidden />
            </Dialog.Close>
          </div>
          <NavList onNavigate={() => onOpenChange(false)} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
