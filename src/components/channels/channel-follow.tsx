"use client";

import { useState } from "react";
import { FollowButton } from "./follow-button";

/** Follow button + live follower count for the channel header. */
export function ChannelFollow({ channelId, channelName, initialFollowing, initialCount }: { channelId: string; channelName: string; initialFollowing: boolean; initialCount: number }) {
  const [count, setCount] = useState(initialCount);
  return (
    <>
      <span className="text-sm text-muted-foreground" aria-live="polite">
        <strong className="font-semibold text-foreground tabular-nums">{count.toLocaleString("en-US")}</strong> follower{count === 1 ? "" : "s"}
      </span>
      <FollowButton channelId={channelId} channelName={channelName} initialFollowing={initialFollowing} onCount={setCount} />
    </>
  );
}
