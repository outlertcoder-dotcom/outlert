import { BadgeCheck, MapPin } from "lucide-react";
import { FallbackImage } from "@/components/ui/fallback-image";
import Link from "next/link";
import { formatDistance, formatPlace } from "@/lib/geo";
import type { ChannelCard as Channel } from "@/server/modules/channels/public";
import { ChannelAvatar } from "./channel-avatar";
import { FollowButton } from "./follow-button";

/** Directory card: cover strip, avatar, name, stats, follow. The name link covers the card. */
export function ChannelCard({
  channel,
  unit = "mi",
  showFollow = true,
}: {
  channel: Channel;
  unit?: "mi" | "km";
  showFollow?: boolean;
}) {
  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-xl border bg-card shadow-xs transition focus-within:ring-2 focus-within:ring-ring hover:-translate-y-0.5 hover:shadow-md">
      <div className="relative h-16 bg-gradient-to-r from-[var(--gradient-from)] to-[var(--gradient-to)]">
        {channel.coverUrl ? (
          <FallbackImage src={channel.coverUrl} alt="" fill sizes="(min-width:1024px) 25vw, 50vw" className="object-cover" fallback={null} />
        ) : null}
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4 pt-0">
        <div className="-mt-7 flex items-end justify-between gap-2">
          <ChannelAvatar name={channel.name} url={channel.avatarUrl} size="lg" ring className="size-14 text-base" />
          {showFollow ? (
            <div className="relative z-10">
              <FollowButton
                channelId={channel.id}
                channelName={channel.name}
                initialFollowing={Boolean(channel.following)}
                size="sm"
                className="min-w-24"
              />
            </div>
          ) : null}
        </div>
        <div className="min-w-0">
          <h3 className="flex items-center gap-1 font-semibold">
            <Link
              href={`/channels/${channel.handle}`}
              className="truncate after:absolute after:inset-0 focus-visible:outline-none"
            >
              {channel.name}
            </Link>
            {channel.verified ? (
              <BadgeCheck className="size-4 shrink-0 text-verified" aria-label="Verified business" />
            ) : null}
          </h3>
          <p className="truncate text-xs text-muted-foreground">
            @{channel.handle}
            {channel.category ? ` · ${channel.category}` : ""}
          </p>
        </div>
        <div className="mt-auto flex items-center justify-between gap-2 text-xs text-muted-foreground">
          {channel.isOnline ? (
            <span />
          ) : (
            <span className="flex min-w-0 items-center gap-1">
              <MapPin className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">
                {`${channel.distanceMiles !== undefined ? `${formatDistance(channel.distanceMiles, unit)} · ` : ""}${formatPlace(channel)}`}
              </span>
            </span>
          )}
          <span className="shrink-0 tabular-nums">
            {channel.followerCount.toLocaleString("en-US")} {channel.followerCount === 1 ? "follower" : "followers"} · {channel.activeDealCount} {channel.activeDealCount === 1 ? "deal" : "deals"}
          </span>
        </div>
      </div>
    </article>
  );
}

export function ChannelCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-xl border bg-card" aria-hidden>
      <div className="h-16 animate-pulse bg-muted" />
      <div className="space-y-2 p-4">
        <div className="-mt-10 size-14 animate-pulse rounded-full border-4 border-card bg-muted" />
        <div className="h-4 w-2/3 animate-pulse rounded bg-muted" />
        <div className="h-3 w-1/3 animate-pulse rounded bg-muted" />
        <div className="h-3 w-full animate-pulse rounded bg-muted" />
      </div>
    </div>
  );
}
