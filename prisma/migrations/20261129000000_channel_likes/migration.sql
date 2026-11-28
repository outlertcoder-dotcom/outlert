-- Channel likes: a member's public thumbs-up for a channel (separate from Follow).
ALTER TABLE "Channel" ADD COLUMN "likeCount" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "ChannelLike" (
    "userId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChannelLike_pkey" PRIMARY KEY ("userId","channelId")
);

CREATE INDEX "ChannelLike_channelId_createdAt_idx" ON "ChannelLike"("channelId", "createdAt");

ALTER TABLE "ChannelLike" ADD CONSTRAINT "ChannelLike_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ChannelLike" ADD CONSTRAINT "ChannelLike_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "Channel"("id") ON DELETE CASCADE ON UPDATE CASCADE;
