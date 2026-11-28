"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { hasSectionSidebar } from "@/config/nav";

/** Renders its children (the global rail or its toggle) except in areas that have their own sidebar. */
export function RailGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return hasSectionSidebar(pathname) ? null : children;
}
