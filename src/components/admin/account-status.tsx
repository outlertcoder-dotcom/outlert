import { Badge } from "@/components/ui/badge";
import type { AccountStatus, ChannelStatus, PlatformRole } from "@/generated/prisma/enums";

export function AccountStatusBadge({ status, until }: { status: AccountStatus | ChannelStatus; until?: Date | null }) {
  if (status === "ACTIVE") return <Badge variant="success">Active</Badge>;
  if (status === "SUSPENDED") return <Badge variant="destructive">Suspended{until ? ` until ${until.toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : ""}</Badge>;
  if (status === "BANNED") return <Badge variant="destructive">Closed</Badge>;
  return <Badge variant="muted">Deactivated</Badge>;
}

export function RoleBadge({ role }: { role: PlatformRole }) {
  if (role === "USER") return null;
  return <Badge variant={role === "OWNER" ? "default" : "outline"}>{role === "OWNER" ? "Owner" : "Admin"}</Badge>;
}
