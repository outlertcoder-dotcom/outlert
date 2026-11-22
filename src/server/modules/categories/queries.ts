import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/server/db/client";
import { withRetry } from "@/server/db/retry";

/**
 * Category reads. Cached across requests ("use cache") and invalidated with
 * revalidateTag("categories") whenever an admin edits categories (Phase 8).
 */
export type CategoryNode = {
  id: string;
  slug: string;
  name: string;
  icon: string | null;
  children: { id: string; slug: string; name: string }[];
};

export async function getCategoryTree(): Promise<CategoryNode[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("categories");

  const roots = await withRetry(() =>
    db.category.findMany({
      where: { parentId: null, isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: {
        id: true,
        slug: true,
        name: true,
        icon: true,
        children: {
          where: { isActive: true },
          orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
          select: { id: true, slug: true, name: true },
        },
      },
    }),
  );
  return roots;
}

export type CategoryDetail = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  icon: string | null;
  parent: { slug: string; name: string } | null;
  children: { slug: string; name: string }[];
  siblings: { slug: string; name: string }[];
};

export async function getCategoryBySlug(slug: string): Promise<CategoryDetail | null> {
  "use cache";
  cacheLife("hours");
  cacheTag("categories", `category:${slug}`);

  const c = await withRetry(() =>
    db.category.findFirst({
      where: { slug, isActive: true },
      select: {
        id: true,
        slug: true,
        name: true,
        description: true,
        icon: true,
        parent: {
          select: {
            slug: true,
            name: true,
            children: { where: { isActive: true }, orderBy: { sortOrder: "asc" }, select: { slug: true, name: true } },
          },
        },
        children: { where: { isActive: true }, orderBy: { sortOrder: "asc" }, select: { slug: true, name: true } },
      },
    }),
  );
  if (!c) return null;
  return {
    id: c.id,
    slug: c.slug,
    name: c.name,
    description: c.description,
    icon: c.icon,
    parent: c.parent ? { slug: c.parent.slug, name: c.parent.name } : null,
    children: c.children,
    siblings: c.parent?.children ?? [],
  };
}

export async function getAllCategorySlugs(): Promise<string[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("categories");
  const rows = await withRetry(() => db.category.findMany({ where: { isActive: true }, select: { slug: true } }));
  return rows.map((r) => r.slug);
}
