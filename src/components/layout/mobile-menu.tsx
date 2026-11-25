"use client";

import { Menu } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { CategoryIcon } from "@/components/categories/category-icon";
import { Logo } from "@/components/layout/logo";
import { NavLink } from "@/components/layout/nav-link";
import { primaryNav } from "@/config/nav";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import type { CategoryNode } from "@/server/modules/categories/queries";

/** Slide-in menu for tablet/phone widths where the side rail is hidden. */
export function MobileMenu({ categories }: { categories: Pick<CategoryNode, "id" | "slug" | "name" | "icon">[] }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu">
          <Menu className="size-5" />
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="w-72 gap-0 p-0">
        <SheetHeader className="border-b">
          <SheetTitle asChild>
            <div>
              <Logo />
            </div>
          </SheetTitle>
          <SheetDescription className="sr-only">Site navigation</SheetDescription>
        </SheetHeader>
        <div className="overflow-y-auto">
          <nav aria-label="Primary" className="flex flex-col gap-0.5 border-b p-3">
            {primaryNav.map((item) => (
              <NavLink
                key={item.href}
                href={item.href}
                match={item.match}
                onClick={() => setOpen(false)}
                className="flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium hover:bg-muted"
                activeClassName="bg-primary-soft text-primary-soft-foreground hover:bg-primary-soft"
              >
                <item.icon className="size-5 text-muted-foreground" aria-hidden />
                {item.label}
              </NavLink>
            ))}
          </nav>
          <nav aria-label="Categories" className="flex flex-col gap-0.5 p-3">
            <p className="px-3 pb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Browse</p>
            {categories.map((c) => (
              <Link
                key={c.id}
                href={`/categories/${c.slug}`}
                onClick={() => setOpen(false)}
                className="flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium hover:bg-muted"
              >
                <CategoryIcon icon={c.icon} className="size-4.5 text-muted-foreground" />
                {c.name}
              </Link>
            ))}
            <Link
              href="/categories"
              onClick={() => setOpen(false)}
              className="px-3 py-2.5 text-sm font-medium text-primary"
            >
              All categories
            </Link>
          </nav>
        </div>
      </SheetContent>
    </Sheet>
  );
}
