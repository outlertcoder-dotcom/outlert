import type { CSSProperties } from "react";
import { CategoryIcon } from "@/components/categories/category-icon";
import { FallbackImage } from "@/components/ui/fallback-image";
import { cn } from "@/lib/cn";

/** Seller photo, or a calm branded tile with the category icon when there isn't one (or it fails to load). */
export function DealImage({ image, icon, title, sizes, priority, className }: { image: { url: string; alt: string } | null; icon: string | null; title: string; sizes: string; priority?: boolean; className?: string }) {
  const tile = <NoPhotoTile icon={icon} title={title} className={className} />;
  if (image) {
    return <FallbackImage src={image.url} alt={image.alt} fill sizes={sizes} priority={priority} className={cn("object-cover", className)} fallback={tile} />;
  }
  return tile;
}

function NoPhotoTile({ icon, title, className }: { icon: string | null; title: string; className?: string }) {
  // Stable hue per title so a grid of fallbacks doesn't look identical.
  let h = 0;
  for (const ch of title) h = (h * 31 + ch.charCodeAt(0)) % 360;
  const hue = 200 + (h % 40); // stays inside the brand's blue range
  return (
    <div
      role="img"
      aria-label={`${title} (no photo)`}
      className={cn(
        "absolute inset-0 grid place-items-center [background:linear-gradient(135deg,hsl(var(--h)_80%_94%),hsl(calc(var(--h)+15)_70%_86%))] dark:[background:linear-gradient(135deg,hsl(var(--h)_45%_22%),hsl(calc(var(--h)+15)_40%_15%))]",
        className,
      )}
      style={{ "--h": hue } as CSSProperties}
    >
      <CategoryIcon icon={icon} className="size-10 text-[hsl(215_60%_35%)] opacity-70 dark:text-[hsl(210_80%_78%)] dark:opacity-80" />
    </div>
  );
}
