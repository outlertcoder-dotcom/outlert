import type { CSSProperties } from "react";
import { CategoryIcon } from "@/components/categories/category-icon";
import { FallbackImage } from "@/components/ui/fallback-image";
import { cn } from "@/lib/cn";

/**
 * Seller photo, or a calm tile with the category icon when there isn't one (or it fails to load).
 * `fit="contain"` (cards) shows the whole product on the grey tile; white photo backgrounds blend into it in light mode.
 */
export function DealImage({ image, icon, title, sizes, priority, className, fit = "cover" }: { image: { url: string; alt: string } | null; icon: string | null; title: string; sizes: string; priority?: boolean; className?: string; fit?: "cover" | "contain" }) {
  const tile = <NoPhotoTile icon={icon} title={title} className={className} />;
  if (image) {
    const fitClass = fit === "contain" ? "object-contain p-3 mix-blend-multiply dark:mix-blend-normal sm:p-4" : "object-cover";
    return <FallbackImage src={image.url} alt={image.alt} fill sizes={sizes} priority={priority} className={cn(fitClass, className)} fallback={tile} />;
  }
  return tile;
}

function NoPhotoTile({ icon, title, className }: { icon: string | null; title: string; className?: string }) {
  // Neutral grey, with a slightly different lightness per title so a grid of fallbacks doesn't look identical.
  let h = 0;
  for (const ch of title) h = (h * 31 + ch.charCodeAt(0)) % 997;
  const shift = h % 4; // 0–3 % lightness
  return (
    <div
      role="img"
      aria-label={`${title} (no photo)`}
      className={cn(
        "absolute inset-0 grid place-items-center [background:linear-gradient(135deg,var(--tile-a),var(--tile-b))] dark:[background:linear-gradient(135deg,var(--tile-da),var(--tile-db))]",
        className,
      )}
      style={
        {
          "--tile-a": `hsl(200 8% ${97 - shift}%)`,
          "--tile-b": `hsl(200 8% ${93 - shift}%)`,
          "--tile-da": `hsl(240 5% ${17 + shift}%)`,
          "--tile-db": `hsl(240 5% ${12 + shift}%)`,
        } as CSSProperties
      }
    >
      <CategoryIcon icon={icon} className="size-10 text-muted-foreground opacity-70" />
    </div>
  );
}
