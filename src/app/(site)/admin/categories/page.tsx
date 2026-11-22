import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { CategoryRow, NewCategoryButton } from "@/components/admin/category-editor";
import { PageHeader } from "@/components/dashboard/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePermissionPage } from "@/server/auth/page-guards";
import { categoryAdminTree } from "@/server/modules/admin/categories";

export const metadata: Metadata = { title: "Categories · Admin", robots: { index: false, follow: false } };

export default function CategoriesAdminPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Categories" description="Rename, reorder and hide categories. Hiding never deletes: old deals keep their category and links keep working." actions={<NewCategoryButton />} />
      <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
        <Tree />
      </Suspense>
    </div>
  );
}

async function Tree() {
  await connection();
  await requirePermissionPage("CATEGORIES_MANAGE", "/admin/categories");
  const tree = await categoryAdminTree();
  return (
    <ul className="flex flex-col gap-3">
      {tree.map((t, i) => (
        <li key={t.id} className="rounded-xl border bg-card px-4 py-1 shadow-xs">
          <CategoryRow c={t} first={i === 0} last={i === tree.length - 1} />
          {t.children.length ? (
            <ul className="border-t">
              {t.children.map((c, j) => (
                <li key={c.id}><CategoryRow c={c} sub first={j === 0} last={j === t.children.length - 1} /></li>
              ))}
            </ul>
          ) : null}
          <div className="border-t py-2 pl-9"><NewCategoryButton parentId={t.id} parentName={t.name} variant="ghost" /></div>
        </li>
      ))}
    </ul>
  );
}
