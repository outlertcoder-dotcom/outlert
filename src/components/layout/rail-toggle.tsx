"use client";

import { Menu } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

const STORAGE_KEY = "outlert_rail";

function apply(collapsed: boolean) {
  if (collapsed) document.documentElement.dataset.rail = "collapsed";
  else delete document.documentElement.dataset.rail;
}

/**
 * Desktop (lg+) menu button: switches the side rail between full width and the
 * compact icon rail. The choice is a per-viewer convenience kept in localStorage;
 * the rail reads it via `data-rail` on <html>, so the rail itself stays a Server Component.
 */
export function RailToggle() {
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    let saved = false;
    try {
      saved = localStorage.getItem(STORAGE_KEY) === "collapsed";
    } catch {
      // Storage blocked: keep the default (expanded).
    }
    apply(saved);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing from browser storage after hydration
    setCollapsed(saved);
  }, []);

  function toggle() {
    const next = !collapsed;
    setCollapsed(next);
    apply(next);
    try {
      localStorage.setItem(STORAGE_KEY, next ? "collapsed" : "expanded");
    } catch {
      // Ignore: the toggle still works for this page view.
    }
  }

  return (
    <Button
      variant="ghost"
      size="icon"
      className="hidden lg:inline-flex"
      onClick={toggle}
      aria-controls="side-rail"
      aria-expanded={!collapsed}
      aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
      title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
    >
      <Menu className="size-5" />
    </Button>
  );
}
