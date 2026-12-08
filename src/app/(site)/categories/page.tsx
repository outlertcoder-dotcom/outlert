import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CategoryIcon } from "@/components/categories/category-icon";
import { Skeleton } from "@/components/ui/skeleton";
import { getCategoryTree } from "@/server/modules/categories/queries";

export const metadata: Metadata = {
  title: "All categories",
  description: "Browse deals by category: electronics, fashion, food, travel, services and more.",
  alternates: { canonical: "/categories" },
};

export default function CategoriesPage() {
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight sm:text-title">All categories</h1>
        <p className="mt-1 text-muted-foreground">Pick a category to see its deals and subcategories.</p>
      </header>
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-lg" />}>
        <CategoryDirectory />
      </Suspense>
    </div>
  );
}

async function CategoryDirectory() {
  const tree = await getCategoryTree();
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {tree.map((c) => (
        <section key={c.id} className="rounded-lg border bg-card p-5 shadow-xs" aria-labelledby={`cat-${c.slug}`}>
          <h2 id={`cat-${c.slug}`} className="flex items-center gap-3">
            <span className="flex size-9 items-center justify-center rounded-md bg-primary-soft text-primary-soft-foreground">
              <CategoryIcon icon={c.icon} className="size-4.5" />
            </span>
            <Link href={`/categories/${c.slug}`} className="font-semibold hover:text-primary hover:underline">
              {c.name}
            </Link>
          </h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {c.children.map((child) => (
              <li key={child.id}>
                <Link
                  href={`/categories/${child.slug}`}
                  className="inline-flex rounded-full border px-3 py-1 text-sm text-foreground/80 transition-colors hover:border-primary/40 hover:bg-primary-soft hover:text-primary-soft-foreground"
                >
                  {child.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
