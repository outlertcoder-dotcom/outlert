import { ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CategoryIcon } from "@/components/categories/category-icon";
import { Suspense } from "react";
import { DealGridSkeleton } from "@/components/deals/deal-grid";
import { DealListing } from "@/components/deals/deal-listing";
import { parseFilters } from "@/lib/deals/filters";
import { getAllCategorySlugs, getCategoryBySlug } from "@/server/modules/categories/queries";

/** Prerender every active category at build time; new ones render on first request. */
export async function generateStaticParams() {
  const slugs = await getAllCategorySlugs();
  // Cache Components requires at least one param; an unseeded DB still builds.
  return slugs.length ? slugs.map((slug) => ({ slug })) : [{ slug: "__none__" }];
}

export async function generateMetadata({ params }: PageProps<"/categories/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const category = await getCategoryBySlug(slug);
  if (!category) return { title: "Category not found", robots: { index: false } };
  const title = category.parent ? `${category.name} deals in ${category.parent.name}` : `${category.name} deals`;
  return {
    title,
    description:
      category.description ?? `Discounts and offers on ${category.name.toLowerCase()} from shops and sellers.`,
    alternates: { canonical: `/categories/${category.slug}` },
    openGraph: { title, url: `/categories/${category.slug}` },
  };
}

export default async function CategoryPage({ params, searchParams }: PageProps<"/categories/[slug]">) {
  const { slug } = await params;
  const category = await getCategoryBySlug(slug);
  if (!category) notFound();

  const chips = category.children.length ? category.children : category.siblings;

  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <ol className="flex flex-wrap items-center gap-1">
          <li>
            <Link href="/categories" className="hover:text-foreground hover:underline">
              Categories
            </Link>
          </li>
          {category.parent && (
            <>
              <ChevronRight className="size-4" aria-hidden />
              <li>
                <Link href={`/categories/${category.parent.slug}`} className="hover:text-foreground hover:underline">
                  {category.parent.name}
                </Link>
              </li>
            </>
          )}
          <ChevronRight className="size-4" aria-hidden />
          <li aria-current="page" className="font-medium text-foreground">
            {category.name}
          </li>
        </ol>
      </nav>

      <header className="flex items-center gap-4">
        <span className="flex size-12 items-center justify-center rounded-lg bg-primary-soft text-primary-soft-foreground">
          <CategoryIcon icon={category.icon} className="size-6" />
        </span>
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-title">{category.name}</h1>
          {category.parent && <p className="text-sm text-muted-foreground">in {category.parent.name}</p>}
        </div>
      </header>

      {chips.length > 0 && (
        <ul
          className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0"
          aria-label="Subcategories"
        >
          {chips.map((c) => {
            const current = c.slug === category.slug;
            return (
              <li key={c.slug} className="shrink-0">
                <Link
                  href={`/categories/${c.slug}`}
                  aria-current={current ? "page" : undefined}
                  className={
                    current
                      ? "inline-flex rounded-full bg-primary px-3.5 py-1.5 text-sm font-medium text-primary-foreground"
                      : "inline-flex rounded-full border bg-card px-3.5 py-1.5 text-sm text-foreground/80 hover:border-foreground/25 hover:bg-primary-soft"
                  }
                >
                  {c.name}
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <Suspense fallback={<DealGridSkeleton count={12} />}>
        <CategoryResults slug={category.slug} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function CategoryResults({ slug, searchParams }: { slug: string; searchParams: PageProps<"/categories/[slug]">["searchParams"] }) {
  const f = parseFilters(await searchParams);
  return <DealListing filters={{ ...f, q: undefined, category: slug }} basePath={`/categories/${slug}`} surface={`category.${slug}`.slice(0, 40)} lockedCategory />;
}
