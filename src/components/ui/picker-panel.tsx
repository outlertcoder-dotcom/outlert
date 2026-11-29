"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";

const PHONE = "(max-width: 639px)";
const subscribe = (cb: () => void) => {
  const m = matchMedia(PHONE);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};

/** True below Tailwind's `sm` breakpoint (phones). False during SSR. */
export function useIsPhone(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => matchMedia(PHONE).matches,
    () => false,
  );
}

/**
 * The surface behind pickers (Combobox, DateTimePicker): a popover anchored to the field
 * on tablets and desktops, a full-width bottom sheet on phones (thumb reach, no tiny popover).
 * `onOpen` runs after it opens, e.g. to move focus into a search box.
 */
export function PickerPanel({
  open,
  onOpenChange,
  trigger,
  title,
  children,
  className,
  onOpen,
  align = "start",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: ReactNode;
  /** Shown as the sheet title on phones; the popover's accessible name elsewhere. */
  title: string;
  children: ReactNode;
  className?: string;
  onOpen?: () => void;
  align?: "start" | "center" | "end";
}) {
  const phone = useIsPhone();
  const focus = (e: Event) => {
    if (!onOpen) return;
    e.preventDefault();
    onOpen();
  };
  // Give focus back to the trigger only if nothing else took it meanwhile: when someone opens the
  // next picker right after choosing in this one, this panel's exit must not steal that focus.
  const restore = (e: Event) => {
    const active = document.activeElement;
    if (active && active !== document.body) e.preventDefault();
  };
  if (phone) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetTrigger asChild>{trigger}</SheetTrigger>
        <SheetContent side="bottom" className={cn("gap-0 p-0 pb-[env(safe-area-inset-bottom)]", className)} aria-describedby={undefined} onOpenAutoFocus={focus} onCloseAutoFocus={restore}>
          <SheetTitle className="px-4 pt-4 pr-12 pb-2">{title}</SheetTitle>
          {children}
        </SheetContent>
      </Sheet>
    );
  }
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align={align} aria-label={title} className={cn("w-[max(var(--radix-popover-trigger-width),18rem)] max-w-[calc(100vw-1.5rem)] p-0", className)} onOpenAutoFocus={focus} onCloseAutoFocus={restore}>
        {children}
      </PopoverContent>
    </Popover>
  );
}
