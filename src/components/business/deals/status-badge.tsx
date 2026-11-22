import type { DealStatus } from "@/generated/prisma/enums";
import { Badge } from "@/components/ui/badge";
import { STATUS_LABEL } from "@/lib/deals/lifecycle";

const VARIANT: Record<DealStatus, "success" | "warning" | "muted" | "destructive" | "default" | "outline"> = {
  PUBLISHED: "success",
  PENDING_REVIEW: "warning",
  DRAFT: "muted",
  PAUSED: "outline",
  EXPIRED: "muted",
  REJECTED: "destructive",
  ARCHIVED: "muted",
  REMOVED: "destructive",
};

export function DealStatusBadge({ status, scheduled }: { status: DealStatus; scheduled?: boolean }) {
  if (status === "PUBLISHED" && scheduled) return <Badge variant="default">Scheduled</Badge>;
  return <Badge variant={VARIANT[status]}>{STATUS_LABEL[status]}</Badge>;
}
