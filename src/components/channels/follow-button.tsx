"use client";

import { Check, LoaderCircle, Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useSession } from "@/lib/auth-client";
import { cn } from "@/lib/cn";
import { setFollowAction } from "@/server/modules/channels/actions";

/**
 * Follow toggle. Optimistic; reports the new follower count to the parent.
 * Visitors get a sign-in prompt. Owners never see it (the page hides it).
 */
export function FollowButton({ channelId, channelName, initialFollowing, size = "default", className, onCount, quiet = false }: { channelId: string; channelName: string; initialFollowing: boolean; size?: "sm" | "default" | "lg"; className?: string; onCount?: (n: number) => void; /** Lists of many channels: a neutral button, so the page is not a wall of colour. */ quiet?: boolean }) {
  const { data: session, isPending: sessionPending } = useSession();
  const pathname = usePathname();
  const [following, setFollowing] = useState(initialFollowing);
  const [optimistic, setOptimistic] = useOptimistic(following);
  const [pending, start] = useTransition();

  if (!session && !sessionPending) {
    return (
      <Popover>
        <PopoverTrigger asChild>
          <Button size={size} variant={quiet ? "secondary" : "default"} className={className}>
            <Plus aria-hidden /> Follow
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-72">
          <p className="text-sm font-semibold">Follow {channelName}</p>
          <p className="mt-1 text-sm text-muted-foreground">Sign in to get notified when they post new deals.</p>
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
      size={size}
      variant={optimistic ? "outline" : quiet ? "secondary" : "default"}
      aria-pressed={optimistic}
      disabled={sessionPending}
      className={cn("min-w-28", className)}
      onClick={(e) => {
        e.preventDefault();
        const next = !optimistic;
        start(async () => {
          setOptimistic(next);
          const r = await setFollowAction({ channelId, follow: next });
          if (!r.ok) {
            toast.error(r.message);
            return;
          }
          setFollowing(r.data.following);
          onCount?.(r.data.followerCount);
          toast.success(r.data.following ? `Following ${channelName}` : `Unfollowed ${channelName}`, { id: `follow-${channelId}` });
        });
      }}
    >
      {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : optimistic ? <Check aria-hidden /> : <Plus aria-hidden />}
      {optimistic ? "Following" : "Follow"}
    </Button>
  );
}
