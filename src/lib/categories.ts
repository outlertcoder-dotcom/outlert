/** A category with its subcategories, as pickers receive it. */
export type CategoryNode = { id: string; slug?: string; name: string; children: { id: string; slug?: string; name: string }[] };

export type CategoryOption = { value: string; label: string; group: string; keywords?: string };

/**
 * Combobox options for a category tree, grouped by top-level category: "Phones & Tablets
 * (general)" then its subcategories. `by` picks the value (ids in forms, slugs in URL filters);
 * `general` names the top-level choice ("All Phones & Tablets" in filters).
 */
export function categoryOptions(tree: CategoryNode[], opts: { by?: "id" | "slug"; general?: (name: string) => string } = {}): CategoryOption[] {
  const key = (c: { id: string; slug?: string }) => (opts.by === "slug" ? (c.slug ?? c.id) : c.id);
  const general = opts.general ?? ((n: string) => `${n} (general)`);
  return tree.flatMap((c) => [
    { value: key(c), label: general(c.name), group: c.name },
    ...c.children.map((ch) => ({ value: key(ch), label: ch.name, group: c.name, keywords: c.name })),
  ]);
}
