"use client";

import { ThumbsUp } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useSession } from "@/lib/auth-client";
import { cn } from "@/lib/cn";
import { setLikeAction } from "@/server/modules/channels/actions";

/**
 * Channel like toggle with its count ("👍 12"). Optimistic. Visitors get a sign-in prompt.
 * Owners see the count only (`readOnly`).
 */
export function LikeButton({
  channelId,
  channelName,
  initialLiked,
  initialCount,
  readOnly = false,
}: {
  channelId: string;
  channelName: string;
  initialLiked: boolean;
  initialCount: number;
  readOnly?: boolean;
}) {
  const { data: session, isPending: sessionPending } = useSession();
  const pathname = usePathname();
  const [state, setState] = useState({ liked: initialLiked, count: initialCount });
  const [optimistic, setOptimistic] = useOptimistic(state);
  const [, start] = useTransition();

  const label = (
    <>
      <ThumbsUp className={cn(optimistic.liked && "fill-current")} aria-hidden />
      {/* "Like" instead of a lonely "0" until the first like. */}
      <span className="tabular-nums">{optimistic.count > 0 ? optimistic.count.toLocaleString("en-US") : "Like"}</span>
    </>
  );
  const name = `Like ${channelName} (${optimistic.count.toLocaleString("en-US")} like${optimistic.count === 1 ? "" : "s"})`;

  if (readOnly) {
    return (
      <span className="inline-flex h-10 items-center gap-1.5 px-1 text-sm text-muted-foreground [&_svg]:size-4">
        {label}
        <span className="sr-only">likes</span>
      </span>
    );
  }

  if (!session && !sessionPending) {
    return (
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="outline" aria-label={name}>
            {label}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-72">
          <p className="text-sm font-semibold">Like {channelName}</p>
          <p className="mt-1 text-sm text-muted-foreground">Sign in to show this channel some love.</p>
          <div className="mt-3 flex gap-2">
            <Button asChild size="sm" className="flex-1">
              <Link href={`/login?next=${encodeURIComponent(pathname)}`}>Sign in</Link>
            </Button>
            <Button asChild size="sm" variant="outline" className="flex-1">
              <Link href={`/signup?next=${encodeURIComponent(pathname)}`}>Sign up</Link>
            </Button>
          </div>
        </PopoverContent>
      </Popover>
    );
  }

  return (
    <Button
      variant="outline"
      aria-pressed={optimistic.liked}
      aria-label={name}
      disabled={sessionPending}
      className={cn(optimistic.liked && "border-primary text-primary")}
      onClick={() => {
        const like = !optimistic.liked;
        start(async () => {
          setOptimistic({ liked: like, count: Math.max(0, optimistic.count + (like ? 1 : -1)) });
          const r = await setLikeAction({ channelId, like });
          if (!r.ok) return void toast.error(r.message);
          setState({ liked: r.data.liked, count: r.data.likeCount });
        });
      }}
    >
      {label}
    </Button>
  );
}
