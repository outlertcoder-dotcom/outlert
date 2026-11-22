import { FolderHeart, Globe, Lock } from "lucide-react";
import Link from "next/link";
import { DealImage } from "@/components/deals/deal-image";

type Tile = { id: string; name: string; description: string | null; isPublic: boolean; count: number; covers: { image: { url: string; alt: string } | null; icon: string | null; title: string }[] };

export function CollectionTiles({ items }: { items: Tile[] }) {
  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((c) => (
        <li key={c.id}>
          <Link href={`/collections/${c.id}`} className="group flex h-full flex-col overflow-hidden rounded-xl border bg-card shadow-xs transition hover:-translate-y-0.5 hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring">
            <div className="grid aspect-[2/1] grid-cols-2 grid-rows-2 gap-0.5 bg-muted">
              {c.covers.length === 0 ? (
                <div className="col-span-2 row-span-2 flex items-center justify-center text-muted-foreground">
                  <FolderHeart className="size-10" aria-hidden />
                </div>
              ) : (
                c.covers.slice(0, 4).map((cv, i) => (
                  <div key={i} className={`relative overflow-hidden ${c.covers.length === 1 ? "col-span-2 row-span-2" : c.covers.length === 2 ? "row-span-2" : c.covers.length === 3 && i === 0 ? "row-span-2" : ""}`}>
                    <DealImage image={cv.image} icon={cv.icon} title={cv.title} sizes="200px" />
                  </div>
                ))
              )}
            </div>
            <div className="flex flex-1 flex-col gap-1 p-4">
              <span className="flex items-center gap-2 font-semibold">
                <span className="truncate">{c.name}</span>
                {c.isPublic ? <Globe className="size-3.5 shrink-0 text-muted-foreground" aria-label="Shared" /> : <Lock className="size-3.5 shrink-0 text-muted-foreground" aria-label="Private" />}
              </span>
              <span className="text-sm text-muted-foreground">
                {c.count} {c.count === 1 ? "deal" : "deals"}
                {c.description ? ` · ${c.description}` : ""}
              </span>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
