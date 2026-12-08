import { LayoutGrid } from "lucide-react";
import Link from "next/link";
import { CategoryIcon } from "@/components/categories/category-icon";

/**
 * One scrolling row of top-level categories (with icons) and a link to all of them. On phones it is the first thing
 * under the header; everywhere it replaces the old category grid at the bottom of the page.
 */
export function CategoryChips({ categories }: { categories: { slug: string; name: string; icon: string | null }[] }) {
  if (!categories.length) return null;
  const chip =
    "flex h-10 shrink-0 items-center gap-2 rounded-full border bg-card px-3.5 text-sm font-medium whitespace-nowrap transition hover:border-foreground/30 hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none";
  return (
    <section aria-labelledby="browse-heading">
      <h2 id="browse-heading" className="sr-only">
        Browse by category
      </h2>
      <ul className="scrollbar-none -mx-3 flex gap-2 overflow-x-auto px-3 sm:-mx-4 sm:px-4">
        {categories.map((c) => (
          <li key={c.slug}>
            <Link href={`/categories/${c.slug}`} className={chip}>
              <CategoryIcon icon={c.icon} className="size-4 text-muted-foreground" />
              {c.name}
            </Link>
          </li>
        ))}
        <li>
          <Link href="/categories" className={chip}>
            <LayoutGrid className="size-4 text-muted-foreground" aria-hidden />
            All categories
          </Link>
        </li>
      </ul>
    </section>
  );
}
