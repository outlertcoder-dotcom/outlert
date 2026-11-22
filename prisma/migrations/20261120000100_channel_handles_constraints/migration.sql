-- Hand-written (not expressible in schema.prisma). Same shape rule as Channel.handle.
ALTER TABLE "ChannelHandleAlias" ADD CONSTRAINT "ChannelHandleAlias_handle_format" CHECK ("handle" ~ '^[a-z0-9][a-z0-9_]{2,29}$');
