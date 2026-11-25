"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Link that styles itself when its route is active (exact or prefix match). */
export function NavLink({
  href,
  match = "prefix",
  className,
  activeClassName,
  children,
  onClick,
}: {
  onClick?: () => void;
  href: string;
  match?: "exact" | "prefix";
  className?: string;
  activeClassName?: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const path = href.split("?")[0];
  const active = match === "exact" ? pathname === path : pathname === path || pathname.startsWith(`${path}/`);
  return (
    <Link
      href={href}
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cn(className, active && activeClassName)}
    >
      {children}
    </Link>
  );
}
