-- Phase 5: channel handle changes (old handles redirect and stay reserved).
ALTER TABLE "Channel" ADD COLUMN "handleChangedAt" TIMESTAMPTZ(3);

CREATE TABLE "ChannelHandleAlias" (
    "handle" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ChannelHandleAlias_pkey" PRIMARY KEY ("handle")
);

CREATE INDEX "ChannelHandleAlias_channelId_idx" ON "ChannelHandleAlias"("channelId");

ALTER TABLE "ChannelHandleAlias" ADD CONSTRAINT "ChannelHandleAlias_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "Channel"("id") ON DELETE CASCADE ON UPDATE CASCADE;
