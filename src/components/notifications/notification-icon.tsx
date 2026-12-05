import {
  BadgeCheck,
  Bell,
  CheckCircle2,
  ClipboardList,
  Clock,
  Flag,
  Megaphone,
  ShieldAlert,
  Sparkles,
  Star,
  Tag,
  UserPlus,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import type { NotificationType } from "@/generated/prisma/enums";

const ICONS: Record<NotificationType, { icon: LucideIcon; cls: string }> = {
  NEW_DEAL_FROM_FOLLOWED: { icon: Tag, cls: "bg-primary-soft text-primary-soft-foreground" },
  SAVED_DEAL_EXPIRING: { icon: Clock, cls: "bg-warning/12 text-warning" },
  INTEREST_MATCH: { icon: Sparkles, cls: "bg-primary-soft text-primary-soft-foreground" },
  NEW_FOLLOWER: { icon: UserPlus, cls: "bg-primary-soft text-primary-soft-foreground" },
  NEW_REVIEW: { icon: Star, cls: "bg-warning/12 text-warning" },
  MODERATION_QUEUE: { icon: ClipboardList, cls: "bg-warning/12 text-warning" },
  DEAL_APPROVED: { icon: CheckCircle2, cls: "bg-success/12 text-success" },
  DEAL_REJECTED: { icon: XCircle, cls: "bg-destructive/10 text-destructive" },
  DEAL_REMOVED: { icon: XCircle, cls: "bg-destructive/10 text-destructive" },
  MODERATION_WARNING: { icon: ShieldAlert, cls: "bg-destructive/10 text-destructive" },
  VERIFICATION_DECISION: { icon: BadgeCheck, cls: "bg-verified/12 text-verified" },
  SECURITY_ALERT: { icon: ShieldAlert, cls: "bg-warning/12 text-warning" },
  SYSTEM_ANNOUNCEMENT: { icon: Megaphone, cls: "bg-primary-soft text-primary-soft-foreground" },
  REPORT_UPDATE: { icon: Flag, cls: "bg-muted text-foreground/80" },
};

export function NotificationIcon({ type }: { type: NotificationType }) {
  const { icon: Icon, cls } = ICONS[type] ?? { icon: Bell, cls: "bg-muted text-muted-foreground" };
  return (
    <span className={`flex size-9 shrink-0 items-center justify-center rounded-full ${cls}`} aria-hidden>
      <Icon className="size-4.5" />
    </span>
  );
}
