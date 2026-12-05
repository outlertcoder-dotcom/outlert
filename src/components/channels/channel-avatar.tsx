import { FallbackImage } from "@/components/ui/fallback-image";
import { cn } from "@/lib/cn";

const SIZES = { sm: "size-9 text-xs", md: "size-12 text-sm", lg: "size-20 text-xl", xl: "size-24 text-2xl sm:size-32 sm:text-3xl" } as const;
const PX = { sm: 36, md: 48, lg: 80, xl: 128 } as const;

/** Channel picture, or initials on a tinted circle. Decorative by default (name is always next to it). */
export function ChannelAvatar({ name, url, size = "md", className, ring = false }: { name: string; url: string | null; size?: keyof typeof SIZES; className?: string; ring?: boolean }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  return (
    <span className={cn("relative grid shrink-0 place-items-center overflow-hidden rounded-full bg-primary-soft font-semibold text-primary-soft-foreground", SIZES[size], ring && "ring-4 ring-background", className)} aria-hidden>
      {url ? <FallbackImage src={url} alt="" width={PX[size] * 2} height={PX[size] * 2} className="size-full object-cover" fallback={initials} /> : initials}
    </span>
  );
}
