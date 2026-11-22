import "server-only";
import { revalidateTag, updateTag } from "next/cache";
import { AppError } from "@/lib/errors";
import { slugify } from "@/lib/slug";
import { hasPermission, type Actor } from "@/server/auth/permissions";
import { writeAudit } from "@/server/audit";
import { db } from "@/server/db/client";

/*
 * Category management (CATEGORIES_MANAGE). Two levels: top-level groups and
 * subcategories. Categories are hidden, never deleted, so old deals keep their
 * category and URLs keep working. Slugs are fixed after creation.
 */

function bust() {
  for (const t of ["categories", "deals"]) {
    try {
      updateTag(t);
    } catch {
      try {
        revalidateTag(t, "max");
      } catch {
        // no cache scope (scripts/tests)
      }
    }
  }
}

function need(actor: Actor) {
  if (!hasPermission(actor, "CATEGORIES_MANAGE")) throw new AppError("FORBIDDEN");
}

export async function categoryAdminTree() {
  const rows = await db.category.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, parentId: true, slug: true, name: true, description: true, icon: true, sortOrder: true, isActive: true, _count: { select: { deals: true, channels: true } } } });
  const top = rows.filter((r) => !r.parentId);
  return top.map((t) => ({ ...t, children: rows.filter((r) => r.parentId === t.id) }));
}

const clean = (v: { name: string; description?: string | null; icon?: string | null }) => {
  const name = v.name.trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 60) throw new AppError("VALIDATION", "Names are 2–60 characters.", { fieldErrors: { name: ["Names are 2–60 characters."] } });
  const icon = v.icon?.trim() || null;
  if (icon && !/^[a-z0-9-]{2,40}$/.test(icon)) throw new AppError("VALIDATION", "Icon must be a Lucide icon name like “shopping-bag”.", { fieldErrors: { icon: ["Use a Lucide icon name like “shopping-bag”."] } });
  return { name, description: v.description?.trim().slice(0, 300) || null, icon };
};

export async function createCategory(actor: Actor, input: { name: string; parentId?: string | null; description?: string | null; icon?: string | null }) {
  need(actor);
  const v = clean(input);
  if (input.parentId) {
    const parent = await db.category.findUnique({ where: { id: input.parentId }, select: { parentId: true } });
    if (!parent) throw new AppError("NOT_FOUND");
    if (parent.parentId) throw new AppError("VALIDATION", "Categories go two levels deep at most.");
  }
  const base = slugify(v.name).slice(0, 50) || "category";
  let slug = base;
  for (let i = 2; await db.category.findUnique({ where: { slug }, select: { id: true } }); i++) slug = `${base}-${i}`;
  const max = await db.category.aggregate({ where: { parentId: input.parentId ?? null }, _max: { sortOrder: true } });
  const c = await db.$transaction(async (tx) => {
    const c = await tx.category.create({ data: { ...v, slug, parentId: input.parentId ?? null, sortOrder: (max._max.sortOrder ?? 0) + 10 } });
    await writeAudit({ actorId: actor.id, actorRole: actor.platformRole, action: "category.create", entityType: "Category", entityId: c.id, after: { slug, name: v.name, parentId: input.parentId ?? null } }, tx);
    return c;
  });
  bust();
  return { id: c.id, slug };
}

export async function updateCategory(actor: Actor, id: string, input: { name: string; description?: string | null; icon?: string | null; isActive: boolean }) {
  need(actor);
  const before = await db.category.findUnique({ where: { id }, select: { name: true, description: true, icon: true, isActive: true } });
  if (!before) throw new AppError("NOT_FOUND");
  const v = clean(input);
  await db.$transaction(async (tx) => {
    await tx.category.update({ where: { id }, data: { ...v, isActive: input.isActive } });
    // Hiding a group hides its subcategories too.
    if (!input.isActive) await tx.category.updateMany({ where: { parentId: id }, data: { isActive: false } });
    await writeAudit({ actorId: actor.id, actorRole: actor.platformRole, action: "category.update", entityType: "Category", entityId: id, before, after: { ...v, isActive: input.isActive } }, tx);
  });
  bust();
}

/** Move a category one step up or down among its siblings. */
export async function moveCategory(actor: Actor, id: string, dir: "up" | "down") {
  need(actor);
  const c = await db.category.findUnique({ where: { id }, select: { id: true, parentId: true } });
  if (!c) throw new AppError("NOT_FOUND");
  const sibs = await db.category.findMany({ where: { parentId: c.parentId }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true } });
  const i = sibs.findIndex((s) => s.id === id);
  const j = dir === "up" ? i - 1 : i + 1;
  if (j < 0 || j >= sibs.length) return;
  [sibs[i], sibs[j]] = [sibs[j]!, sibs[i]!];
  await db.$transaction([...sibs.map((s, k) => db.category.update({ where: { id: s.id }, data: { sortOrder: (k + 1) * 10 } })), db.auditLog.create({ data: { actorId: actor.id, actorRole: actor.platformRole, action: "category.reorder", entityType: "Category", entityId: id, after: { dir } } })]);
  bust();
}
